import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RunLogSheet } from '../src/features/running/RunLogSheet';
import { preset } from '../src/features/running/runPlan';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Text: 'Text',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
  useColorScheme: () => 'light',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

const today = '2026-12-14';
const plan = { ...preset('easy', 'fr'), id: 'run', date: '2026-12-12' };
let root: ReactTestRenderer;
const byId = (testID: string) => root.root.findByProps({ testID });
const field = (name: string) => byId('run-log-' + name);
const type = (name: string, value: string) =>
  act(async () => field(name).props.onChangeText(value));
const save = () => act(async () => field('save').props.onPress());

async function open(
  props: Partial<React.ComponentProps<typeof RunLogSheet>> = {},
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  await act(async () => {
    root = create(
      <RunLogSheet
        today={today}
        locale="fr"
        unit="km"
        onSave={onSave}
        onClose={onClose}
        {...props}
      />,
    );
  });
  return { onSave, onClose };
}
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.unstubAllGlobals();
});

it('logs the actual run on the planned day, using decimal commas and live pace', async () => {
  const { onSave, onClose } = await open({ plan });
  expect(renderedText(field('date'))).toContain('12 décembre 2026');
  for (const name of ['minutes', 'seconds', 'distance'])
    expect(field(name).props.value).toBe('');
  await save();
  await type('minutes', '27');
  await type('seconds', '60');
  await save();
  expect(onSave).not.toHaveBeenCalled();
  await type('seconds', '30');
  await type('distance', '5,5');
  await type('note', '  En forêt  ');
  expect(renderedText(field('pace'))).toBe('5:00 /km');
  await save();
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    date: plan.date,
    title: plan.title,
    seconds: 1650,
    meters: 5500,
    note: 'En forêt',
  });
  expect(onClose).toHaveBeenCalledOnce();
});

it('uses today and the stopwatch duration, converts miles and preserves edits after a failed save', async () => {
  const { onSave, onClose } = await open({
    plan,
    elapsed: 485,
    locale: 'en',
    unit: 'mi',
  });
  expect(field('minutes').props.value).toBe('8');
  expect(field('seconds').props.value).toBe('05');
  await type('distance', '1');
  expect(renderedText(field('pace'))).toBe('8:05 /mi');
  onSave.mockRejectedValueOnce(new Error('SAVE_FAILED'));
  await save();
  expect(onClose).not.toHaveBeenCalled();
  expect(field('distance').props.value).toBe('1');
  await save();
  expect(onSave).toHaveBeenLastCalledWith({
    date: today,
    title: plan.title,
    seconds: 485,
    meters: 1609.344,
  });
  expect(onClose).toHaveBeenCalledOnce();
});

it('prevents future dates and allows a timed run without distance', async () => {
  const { onSave } = await open({
    plan: { ...plan, date: '2026-12-15', target: { meters: 5000 } },
  });
  expect(renderedText(field('date'))).toContain('Aujourd’hui');
  await type('minutes', '30');
  await act(async () => field('date').props.onPress());
  expect(byId('calendar-day-2026-12-15').props.disabled).toBe(true);
  await act(async () => byId('calendar-day-2026-12-13').props.onPress());
  await save();
  expect(onSave.mock.calls).toStrictEqual([
    [{ date: '2026-12-13', title: plan.title, seconds: 1800 }],
  ]);
});
it('keeps GPS precision on metadata edits and detaches the route after a manual correction', async () => {
  const track = {
    points: [
      { latitude: 1, longitude: 2, meters: 0, elapsedMs: 0 },
      { latitude: 1.01, longitude: 2, meters: 1112.349, elapsedMs: 300000 },
    ],
    meters: 1112.349,
    gain: 0,
  };
  const { onSave } = await open({ track, elapsed: 300 });
  await act(async () => field('edit').props.onPress());
  expect(field('distance').props.value).toBe('1,112');
  await type('title', 'Matin');
  onSave.mockRejectedValueOnce(new Error('SAVE_FAILED'));
  await save();
  expect(onSave.mock.calls[0]![0]).toMatchObject({
    title: 'Matin',
    track,
    meters: 1112.349,
  });
  await type('distance', '1,2');
  await save();
  expect(onSave.mock.calls[1]![0]).toEqual({
    title: 'Matin',
    seconds: 300,
    date: today,
    meters: 1200,
  });
});
