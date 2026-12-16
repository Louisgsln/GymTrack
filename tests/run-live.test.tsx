import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RunLive } from '../src/features/running/RunLive';
import { metersPerUnit } from '../src/features/running/runStats';
import { emptyTrack, type RunTrack } from '../src/features/running/runTrack';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: object) => styles },
  useColorScheme: () => 'dark',
  Platform: { OS: 'android' },
}));

let root: ReactTestRenderer;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  await act(async () => root?.unmount());
});

function track(...samples: [number, number][]): RunTrack {
  return {
    meters: samples.at(-1)![0],
    gain: null,
    points: samples.map(([meters, seconds]) => ({
      latitude: 0,
      longitude: 0,
      meters,
      elapsedMs: seconds * 1000,
    })),
  };
}
const text = () => renderedText(root.root);
const laps = (label = 'Passages') =>
  root.root.findByProps({ accessibilityLabel: label }).props;

it('shows live distance, the rolling and average paces, and expandable split times', async () => {
  const route = track([0, 0], [1000, 360], [2000, 660], [2250, 720]);
  await act(async () => {
    root = create(
      <RunLive
        track={route}
        elapsedMs={720000}
        locale="fr"
        unit="km"
        running
        complete={false}
        pace={300}
      />,
    );
  });
  expect(text()).toContain('2,25 km');
  expect(
    renderedText(root.root.findByProps({ testID: 'run-timer-elapsed' })),
  ).toBe('12:00');
  expect(text()).toContain('Allure cible · 5:00 /km');
  expect(text()).toContain('Allure sur 30 s4′00″ /km');
  expect(text()).toContain('Allure moyenne5′20″ /km');
  expect(text()).toContain('Kilomètre 3');
  expect(text()).toContain('750 m restants');
  expect(text()).toContain('Dernier km en 5′00″');
  expect(text()).not.toContain('Km 1');
  await act(async () => laps().onPress());
  expect(laps().accessibilityState.expanded).toBe(true);
  expect(text()).toContain('Km 16:006′00″');
  expect(text()).toContain('Km 2 ★5:005′00″');
  expect(text()).toContain('250 m1:004′00″');
  await act(async () => laps().onPress());
  expect(text()).not.toContain('Km 2 ★');
});

it('uses miles for the pace, completed splits, and remaining distance while paused', async () => {
  const mile = metersPerUnit('mi');
  const route = track([0, 0], [mile, 480], [mile * 1.5, 720]);
  await act(async () => {
    root = create(
      <RunLive
        track={route}
        elapsedMs={720000}
        locale="en"
        unit="mi"
        running={false}
        complete={false}
      />,
    );
  });
  expect(text()).toContain('1.50 mi');
  expect(text()).toContain('Paused');
  expect(text()).toContain('30 s pace— /mi');
  expect(text()).toContain('Average pace8′00″ /mi');
  expect(text()).toContain('Mile 2');
  expect(text()).toContain('0.50 mi left');
  expect(text()).toContain('Last mile in 8′00″');
  await act(async () => laps('Splits').onPress());
  expect(text()).toContain('Mi 1 ★8:008′00″');
  expect(text()).toContain('0.50 mi4:008′00″');
});

it('does not make up a pace or a previous split while waiting for movement', async () => {
  await act(async () => {
    root = create(
      <RunLive
        track={emptyTrack()}
        elapsedMs={8000}
        locale="fr"
        unit="km"
        running
        complete={false}
      />,
    );
  });
  expect(text()).toContain('0,00 km');
  expect(text()).toContain('Allure moyenne— /km');
  expect(text()).not.toContain('Dernier km');
  expect(laps().disabled).toBe(true);
});

it('shows the final table without prompting for another kilometre once a plan ends', async () => {
  await act(async () => {
    root = create(
      <RunLive
        track={track([0, 0], [1000, 330])}
        elapsedMs={330000}
        locale="fr"
        unit="km"
        running={false}
        complete
      />,
    );
  });
  expect(text()).toContain('Séance terminée');
  expect(text()).toContain('Meilleur km5′30″ /km');
  expect(text()).toContain('Km 1 ★5:305′30″');
  expect(text()).not.toContain('Kilomètre 2');
});
