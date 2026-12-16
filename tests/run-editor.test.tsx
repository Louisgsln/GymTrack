import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RunEditor } from '../src/features/running/RunEditor';
import { preset } from '../src/features/running/runPlan';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles },
  useColorScheme: () => 'light',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

const today = '2026-12-14';
const id = '00000000-0000-4000-8000-000000000001';
const template = {
  ...preset('interval', 'fr'),
  id,
  title: 'Piste du matin',
  target: { meters: 400 },
  repeats: 8,
  recovery: 45,
  pace: 270,
  note: 'Finir en souplesse',
};
let root: ReactTestRenderer;

async function open(
  props: Partial<React.ComponentProps<typeof RunEditor>> = {},
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  await act(async () => {
    root = create(
      <RunEditor
        draft={{ date: today }}
        schedule={{ plans: [], templates: [] }}
        strength={new Map()}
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

const text = () => renderedText(root.root);
const button = (label: string) =>
  root.root.find(
    (node) =>
      String(node.type) === 'Pressable' &&
      (node.props.testID === label ||
        node.props.accessibilityLabel === label ||
        renderedText(node).startsWith(label)),
  );
const tap = (label: string) => act(async () => button(label).props.onPress());
const field = (label: string) =>
  root.root.find(
    (node) =>
      String(node.type) === 'TextInput' &&
      node.props.accessibilityLabel === label,
  );
const type = (label: string, value: string) =>
  act(async () => field(label).props.onChangeText(value));
const save = () => tap('run-editor-save');

it('preserves canonical targets when renaming in miles and keeps the draft on calendar close', async () => {
  const { onClose, onSave } = await open({
    unit: 'mi',
    draft: { id, date: today, workout: template },
  });
  await type('Nom de la séance', 'Intervalles');
  await tap('run-pick-date');
  await tap('sheet-close');
  expect(onClose).not.toHaveBeenCalled();
  await save();
  expect(onSave.mock.calls[0]![0].workout).toMatchObject({
    title: 'Intervalles',
    target: { meters: 400 },
    pace: 270,
  });
});

it('plans a weekly series across a year boundary and shows existing strength and running sessions for the chosen day', async () => {
  const date = '2027-01-06';
  const other = { ...preset('tempo', 'fr'), id, date, title: 'Sortie du club' };
  const { onSave, onClose } = await open({
    schedule: { plans: [other], templates: [] },
    strength: new Map([[3, 'Jambes']]),
  });
  expect(text()).not.toContain('Jambes');
  await tap('run-pick-date');
  await tap('Mois suivant');
  await tap('calendar-day-' + date);
  expect(text()).toContain('Jambes');
  expect(text()).toContain(other.title);
  await tap('run-repeat');
  expect(button('Semaines −').props.disabled).toBe(true);
  await tap('Semaines +');
  await tap('Semaines +');
  expect(text()).toContain('20 janvier 2027');
  await save();
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    action: 'plan',
    date,
    weeks: 3,
    workout: preset('easy', 'fr'),
  });
  expect(onClose).toHaveBeenCalledOnce();
});

it('validates interval seconds and saves work, recovery, pace, warm-up, cool-down and instructions separately', async () => {
  const { onSave } = await open();
  await type('Nom de la séance', '  Relances  ');
  await tap('run-kind-interval');
  await tap('Répétitions +');
  await type('Effort (min)', '2');
  await type('Effort (s)', '15');
  await type('Récupération (min)', '0');
  await type('Récupération (s)', '60');
  expect(button('run-editor-save').props.disabled).toBe(true);
  await save();
  expect(onSave).not.toHaveBeenCalled();
  await type('Récupération (s)', '45');
  await tap('run-options');
  await type('Échauffement (min)', '12');
  await type('Retour au calme (min)', '8');
  await type('Allure /km (min)', '4');
  await type('Allure /km (s)', '30');
  await type('Consignes (facultatif)', '  Sur piste  ');
  await save();
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    action: 'plan',
    date: today,
    weeks: 1,
    workout: {
      title: 'Relances',
      kind: 'interval',
      target: { seconds: 135 },
      repeats: 7,
      recovery: 45,
      warmup: 720,
      cooldown: 480,
      pace: 270,
      note: 'Sur piste',
    },
  });
});

it('accepts a decimal comma for the distance per repeat and saves metres without multiplying by the repeat count', async () => {
  const { onSave } = await open();
  await tap('run-kind-interval');
  await tap('run-mode-distance');
  for (const invalid of ['0', '1,2.3', '-0,6']) {
    await type('Distance (km)', invalid);
    expect(button('run-editor-save').props.disabled).toBe(true);
  }
  await type('Distance (km)', '0,6');
  expect(text()).toContain('6 × 600 m');
  await save();
  expect(onSave.mock.calls[0]?.[0].workout).toMatchObject({
    target: { meters: 600 },
    repeats: 6,
    recovery: 60,
  });
});

it('converts miles and per-mile pace to metres and seconds per kilometre for a reusable session with no date', async () => {
  const { onSave } = await open({
    draft: { template: true, date: today },
    locale: 'en',
    unit: 'mi',
  });
  expect(root.root.findAllByProps({ testID: 'run-pick-date' })).toHaveLength(0);
  expect(root.root.findAllByProps({ testID: 'run-repeat' })).toHaveLength(0);
  await tap('run-mode-distance');
  await type('Distance (mi)', '2.5');
  await tap('run-options');
  await type('Pace /mi (min)', '8');
  await type('Pace /mi (s)', '15');
  await save();
  const change = onSave.mock.calls[0]?.[0];
  expect(change.action).toBe('template');
  expect(change).not.toHaveProperty('date');
  expect(change).not.toHaveProperty('weeks');
  expect(change.workout.target.meters).toBeCloseTo(4023.36, 5);
  expect(change.workout.pace).toBeCloseTo(495 / 1.609344, 5);
});

it('copies a saved session into a new plan without reusing its id or changing the date', async () => {
  const { onSave } = await open({
    schedule: { plans: [], templates: [template] },
  });
  await tap('Choisir dans mes séances');
  await tap(template.title);
  expect(field('Distance (km)').props.value).toBe('0,4');
  await tap('Répétitions −');
  await save();
  const change = onSave.mock.calls[0]?.[0];
  expect(change).toMatchObject({ action: 'plan', date: today, weeks: 1 });
  expect(change.id).toBeUndefined();
  expect(change.workout).not.toHaveProperty('id');
  expect(change.workout).toMatchObject({
    title: template.title,
    repeats: 7,
    recovery: 45,
    note: template.note,
    pace: 270,
  });
  expect(template.repeats).toBe(8);
});

it('reschedules only the edited occurrence without offering to repeat it again', async () => {
  const existing = { ...template, date: '2026-12-22' };
  const { onSave } = await open({
    draft: { id, date: existing.date, workout: existing },
    schedule: { plans: [existing], templates: [] },
  });
  expect(text()).not.toContain('Ce jour-là');
  expect(root.root.findAllByProps({ testID: 'run-repeat' })).toHaveLength(0);
  await tap('run-pick-date');
  await tap('Aujourd’hui');
  await type('Nom de la séance', 'Piste du soir');
  await save();
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    action: 'plan',
    id,
    date: today,
    weeks: 1,
    workout: expect.objectContaining({
      title: 'Piste du soir',
      target: { meters: 400 },
      recovery: 45,
      pace: 270,
      note: template.note,
    }),
  });
});

it('preserves the draft after a failed save and guards the retry against double taps', async () => {
  const { onSave, onClose } = await open();
  await type('Nom de la séance', 'Bords de Seine');
  onSave.mockRejectedValueOnce(new Error('SAVE_FAILED'));
  await save();
  expect(text()).toContain('Enregistrement impossible');
  expect(field('Nom de la séance').props.value).toBe('Bords de Seine');
  expect(onClose).not.toHaveBeenCalled();
  const retry = Promise.withResolvers<void>();
  onSave.mockReturnValueOnce(retry.promise);
  const press = button('run-editor-save').props.onPress;
  await act(async () => {
    void press();
    void press();
  });
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(button('run-editor-save').props.disabled).toBe(true);
  expect(button('sheet-close').props.disabled).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => retry.resolve());
  expect(onSave.mock.calls[1]).toEqual(onSave.mock.calls[0]);
  expect(onClose).toHaveBeenCalledOnce();
});
