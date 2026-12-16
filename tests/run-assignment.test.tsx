import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RunAssignment } from '../src/features/running/RunAssignment';
import { preset } from '../src/features/running/runPlan';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Text: 'Text',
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

const easy = { ...preset('easy', 'fr'), id: 'easy' };
const long = {
  ...preset('long', 'fr'),
  id: 'long',
  target: { meters: 8046.72 },
};
let root: ReactTestRenderer;
const choice = (id: string) =>
  root.root.findByProps({ testID: 'run-assignment-' + id });
const tap = (id: string) => act(async () => choice(id).props.onPress());
const checked = (id: string) => choice(id).props.accessibilityState.checked;

async function open(
  props: Partial<React.ComponentProps<typeof RunAssignment>> = {},
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const callbacks = {
    onAssign: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    onCreate: vi.fn(),
    onOneOff: vi.fn(),
  };
  await act(async () => {
    root = create(
      <RunAssignment
        date="2026-12-16"
        locale="fr"
        unit="km"
        templates={[easy, long]}
        {...callbacks}
        {...props}
      />,
    );
  });
  return callbacks;
}

afterEach(async () => {
  await act(async () => root?.unmount());
  vi.unstubAllGlobals();
});

it('shows the weekday, weekly recurrence and strength session, and assigns a saved run immediately', async () => {
  const { onAssign, onClose } = await open({
    selected: long,
    strength: 'Jambes',
  });
  const text = renderedText(root.root);
  expect(text).toContain('Mercredi');
  expect(text).toContain('Chaque mercredi à partir du 16 déc.');
  expect(renderedText(choice('rest'))).toContain('Pas de course');
  expect(text).toContain('Musculation · Jambes');
  expect(renderedText(choice('easy'))).toContain('30 min');
  expect(choice('easy').props.accessibilityRole).toBe('radio');
  expect(checked('long')).toBe(true);
  expect(checked('rest')).toBe(false);
  await tap('easy');
  expect(onAssign).toHaveBeenCalledExactlyOnceWith(easy.id);
  expect(onClose).toHaveBeenCalledOnce();
});

it('keeps the previous selection on failure and lets the user retry a rest day', async () => {
  const { onAssign, onClose } = await open({
    selected: easy,
    locale: 'en',
    unit: 'mi',
  });
  expect(renderedText(root.root)).toContain('Every Wednesday');
  expect(renderedText(choice('long'))).toContain('5 mi');
  onAssign.mockRejectedValueOnce(new Error('SAVE_FAILED'));
  await tap('rest');
  expect(onClose).not.toHaveBeenCalled();
  expect(checked('easy')).toBe(true);
  expect(checked('rest')).toBe(false);
  expect(choice('error').props.accessibilityRole).toBe('alert');
  await tap('rest');
  expect(onAssign.mock.calls).toEqual([[null], [null]]);
  expect(onClose).toHaveBeenCalledOnce();
});

it('prevents a second action while the assignment is saving and closes only after success', async () => {
  const { onAssign, onClose, onCreate } = await open();
  const gate = Promise.withResolvers<void>();
  onAssign.mockReturnValueOnce(gate.promise);
  await act(async () => {
    void choice('long').props.onPress();
    void choice('easy').props.onPress();
    choice('create').props.onPress();
  });
  expect(onAssign).toHaveBeenCalledExactlyOnceWith(long.id);
  expect(onCreate).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(root.root.findByProps({ testID: 'sheet-close' }).props.disabled).toBe(
    true,
  );
  await act(async () => gate.resolve());
  expect(onClose).toHaveBeenCalledOnce();
});

it('keeps creation and one-off scheduling available without saved sessions', async () => {
  const { onCreate, onOneOff, onAssign, onClose } = await open({
    templates: [],
  });
  expect(checked('rest')).toBe(true);
  expect(renderedText(choice('one-off'))).toContain('16 déc.');
  await tap('create');
  await tap('one-off');
  expect(onCreate).toHaveBeenCalledOnce();
  expect(onOneOff).toHaveBeenCalledOnce();
  expect(onAssign).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
