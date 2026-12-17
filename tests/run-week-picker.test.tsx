import React, { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RunWeekPicker } from '../src/features/running/RunWeekPicker';
import { preset, type Locale } from '../src/features/running/runPlan';
import { renderedText } from './helpers/renderedText';

const alert = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({
  Alert: { alert },
  Platform: { OS: 'android' },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles },
  useColorScheme: () => 'dark',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

const template = {
  ...preset('easy', 'fr'),
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Quais',
  target: { meters: 8046.72 },
};
const other = {
  ...preset('tempo', 'fr'),
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Tempo en côte',
};
type Days = React.ComponentProps<typeof RunWeekPicker>['days'];
const initialDays: Days = [
  { date: '2026-12-28', selected: [template] },
  { date: '2026-12-29', selected: [], strength: 'Jambes' },
  { date: '2026-12-30', selected: [other], strength: 'Bras' },
  { date: '2026-12-31', selected: [] },
  { date: '2027-01-01', selected: [] },
  { date: '2027-01-02', selected: [] },
  { date: '2027-01-03', selected: [] },
];
let root: ReactTestRenderer;
async function open(locale: Locale = 'fr') {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const onClose = vi.fn();
  const save = vi
    .fn<(date: string, id: string, selected: boolean) => Promise<void>>()
    .mockResolvedValue(undefined);
  function Week() {
    const [days, setDays] = useState(initialDays);
    return (
      <RunWeekPicker
        locale={locale}
        template={template}
        unit={locale === 'fr' ? 'km' : 'mi'}
        days={days}
        onClose={onClose}
        onAssign={async (date, id, selected) => {
          await save(date, id, selected);
          setDays((week) =>
            week.map((day) =>
              day.date === date
                ? {
                    ...day,
                    selected: selected
                      ? [...day.selected, template]
                      : day.selected.filter((item) => item.id !== id),
                  }
                : day,
            ),
          );
        }}
      />
    );
  }
  await act(async () => {
    root = create(<Week />);
  });
  return { onClose, save };
}
afterEach(async () => {
  await act(async () => root?.unmount());
  alert.mockClear();
  vi.unstubAllGlobals();
});

const button = (id: string) =>
  root.root.find(
    (node) => String(node.type) === 'Pressable' && node.props.testID === id,
  );
const day = (n: number) => button('run-week-day-' + n);
const tap = (n: number) => act(async () => day(n).props.onPress());
const done = () => act(async () => button('run-week-done').props.onPress());

it('adds and removes recurring runs across the same week, keeping strength visible until done', async () => {
  const { save, onClose } = await open();
  expect(renderedText(root.root)).toContain('Chaque semaine');
  expect(renderedText(root.root)).toContain('28 déc. 2026');
  expect(renderedText(root.root)).toContain('8,047 km');
  const rows = root.root.findAll(
    (node) =>
      String(node.type) === 'Pressable' &&
      node.props.accessibilityRole === 'checkbox',
  );
  expect(
    rows.map((row) => row.props.accessibilityLabel.split(' · ')[0]),
  ).toEqual([
    'Lundi',
    'Mardi',
    'Mercredi',
    'Jeudi',
    'Vendredi',
    'Samedi',
    'Dimanche',
  ]);
  expect(day(1).props.accessibilityState.checked).toBe(true);
  expect(renderedText(day(7))).toContain('Repos');
  await tap(2);
  await tap(7);
  await tap(1);
  expect(save.mock.calls).toEqual([
    ['2026-12-29', template.id, true],
    ['2027-01-03', template.id, true],
    ['2026-12-28', template.id, false],
  ]);
  expect(day(1).props.accessibilityState.checked).toBe(false);
  expect(day(2).props.accessibilityState.checked).toBe(true);
  expect(day(7).props.accessibilityState.checked).toBe(true);
  expect(renderedText(day(2))).toContain('Jambes');
  expect(alert).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  await done();
  expect(onClose).toHaveBeenCalledOnce();
});

it('adds and removes a second run without changing the existing weekday assignments', async () => {
  const { save, onClose } = await open('en');
  expect(renderedText(root.root)).toContain('every week');
  expect(renderedText(root.root)).toContain('5 mi');
  expect(renderedText(day(3))).toContain(other.title);
  await tap(3);
  expect(alert).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledExactlyOnceWith('2026-12-30', template.id, true);
  expect(day(3).props.accessibilityState.checked).toBe(true);
  expect(renderedText(day(3))).toContain(other.title);
  expect(renderedText(day(3))).toContain(template.title);
  await tap(3);
  expect(save).toHaveBeenLastCalledWith('2026-12-30', template.id, false);
  expect(day(3).props.accessibilityState.checked).toBe(false);
  expect(renderedText(day(3))).toContain(other.title);
  expect(renderedText(day(3))).not.toContain(template.title);
  expect(renderedText(day(3))).toContain('Bras');
  expect(onClose).not.toHaveBeenCalled();
});

it('locks changes and dismissal while saving, then permits a failed removal to be retried', async () => {
  const { save, onClose } = await open();
  let reject!: (err: Error) => void;
  save.mockReturnValueOnce(
    new Promise<void>((_, fail) => {
      reject = fail;
    }),
  );
  await act(async () => {
    day(1).props.onPress();
    day(1).props.onPress();
    day(4).props.onPress();
  });
  expect(save).toHaveBeenCalledOnce();
  expect(day(4).props.disabled).toBe(true);
  expect(button('sheet-close').props.disabled).toBe(true);
  expect(button('run-week-done').props.disabled).toBe(true);
  await done();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => reject(new Error('SAVE_FAILED')));
  expect(renderedText(root.root)).toContain('Impossible d’enregistrer ce jour');
  expect(day(1).props.accessibilityState.checked).toBe(true);
  await tap(1);
  expect(save).toHaveBeenLastCalledWith('2026-12-28', template.id, false);
  expect(day(1).props.accessibilityState.checked).toBe(false);
  expect(renderedText(root.root)).not.toContain('Impossible d’enregistrer');
  await act(async () => button('sheet-close').props.onPress());
  expect(onClose).toHaveBeenCalledOnce();
});
