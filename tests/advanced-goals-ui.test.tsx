import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AdvancedGoalSheet,
  type AdvancedGoals,
} from '../src/features/nutrition/AdvancedGoalSheet';
import {
  nutritionGoalsFr as fr,
  nutritionGoalsEn as en,
} from '../src/i18n/nutritionGoals';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Platform: { OS: 'android' },
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer;
afterEach(() => {
  act(() => root?.unmount());
});

function mount(locale: 'fr' | 'en', value: AdvancedGoals) {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const onClose = vi.fn();
  const onApply = vi.fn();
  act(() => {
    root = create(
      <AdvancedGoalSheet
        locale={locale}
        value={value}
        onClose={onClose}
        onApply={onApply}
      />,
    );
  });
  return { onClose, onApply };
}
const find = (type: string, label: string) =>
  root.root.find(
    (n) => String(n.type) === type && n.props.accessibilityLabel === label,
  );
const tap = (label: string) =>
  act(() => {
    find('Pressable', label).props.onPress();
  });
const type = (label: string, value: string) =>
  act(() => {
    find('TextInput', label).props.onChangeText(value);
  });

describe('Advanced nutrition options', () => {
  it('applies signed decimal adjustments and clears disabled or erased settings', () => {
    const { onApply } = mount('fr', {
      fiberG: 15,
      exerciseCalorieMode: 'PERCENTAGE',
      exerciseCaloriePercent: 70,
    });
    type(fr['nutritionGoals.fiberG'], '');
    type(fr['nutritionGoals.sodiumMg'], '2000');
    tap('Activité');
    type(fr['nutritionGoals.restDayCarbsDeltaG'], '22,5');
    tap('Inverser le signe de ' + fr['nutritionGoals.restDayCarbsDeltaG']);
    type(fr['nutritionGoals.exerciseCaloriePercent'], '999');
    tap(fr['nutritionGoals.exerciseMode.OFF']);
    expect(
      root.root.findAllByProps({
        accessibilityLabel: fr['nutritionGoals.exerciseCaloriePercent'],
      }),
    ).toHaveLength(0);
    tap('Affichage');
    expect(
      root.root.findAllByProps({
        accessibilityLabel: fr['nutritionGoals.netCarbsRegion.US'],
      }),
    ).toHaveLength(0);
    tap(fr['nutritionGoals.carbDisplayMode.NET_CARBS']);
    tap(fr['nutritionGoals.netCarbsRegion.US']);
    tap(fr['nutritionGoals.applyOptions']);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        fiberG: undefined,
        sodiumMg: 2000,
        exerciseCalorieMode: 'OFF',
        exerciseCaloriePercent: undefined,
        restDayCarbsDeltaG: -22.5,
        carbDisplayMode: 'NET_CARBS',
        netCarbsRegion: 'US',
      }),
    );
  });

  it('returns to an invalid target on apply and discards draft changes on close', () => {
    const { onApply, onClose } = mount('en', { dashboardMode: 'HEART' });
    type(en['nutritionGoals.fiberG'], '501');
    tap('Activity');
    type(en['nutritionGoals.trainingDayProteinDeltaG'], '-501');
    tap('Display');
    tap(en['nutritionGoals.applyOptions']);
    expect(find('TextInput', en['nutritionGoals.fiberG']).props.value).toBe(
      '501',
    );
    type(en['nutritionGoals.fiberG'], '500');
    tap(en['nutritionGoals.applyOptions']);
    expect(
      find('TextInput', en['nutritionGoals.trainingDayProteinDeltaG']).props
        .value,
    ).toBe('-501');
    act(() => {
      root.root.findByProps({ testID: 'sheet-close' }).props.onPress();
    });
    expect(onClose).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
  });
});
