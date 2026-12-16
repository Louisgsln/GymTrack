import React from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RunRecap } from '../src/features/running/RunRecap';
import { preset } from '../src/features/running/runPlan';
import type { RunTrack } from '../src/features/running/runTrack';
import type { ActivityEntry } from '../src/types/healthProgress';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: object) => styles },
  useColorScheme: () => 'dark',
}));

const plan = {
  ...preset('easy', 'fr'),
  id: 'run',
  date: '2026-12-15',
  pace: 300,
  target: { meters: 3000 },
};
const previous: ActivityEntry = {
  id: 'old',
  ownerId: 'user',
  revision: 1,
  diaryDate: '2026-12-14',
  createdAt: '2026-12-14T08:00:00Z',
  updatedAt: '2026-12-14T08:00:00Z',
  activityType: 'RUNNING',
  label: 'Run',
  durationMinutes: 10,
  distanceMeters: 1500,
  caloriesEstimated: 0,
  source: 'MANUAL_CARDIO',
};

// Two segments, with a pause and a partial lap faster than either complete lap.
const track: RunTrack = {
  meters: 2200,
  gain: 10,
  points: [
    { latitude: 0, longitude: 179.99, meters: 0, elapsedMs: 0 },
    { latitude: 0, longitude: 179.999, meters: 1000, elapsedMs: 300000 },
    {
      latitude: 0,
      longitude: -179.999,
      meters: 1000,
      elapsedMs: 300000,
      breakBefore: true,
    },
    { latitude: 0, longitude: -179.99, meters: 2000, elapsedMs: 570000 },
    { latitude: 0, longitude: -179.988, meters: 2200, elapsedMs: 615000 },
  ],
};

let root: ReactTestRenderer;
async function open(
  overrides: Partial<React.ComponentProps<typeof RunRecap>> = {},
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => {
    root = create(
      <RunRecap
        track={track}
        elapsedSeconds={615}
        locale="fr"
        unit="km"
        plan={plan}
        {...overrides}
      />,
    );
  });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.unstubAllGlobals();
});
const text = () => renderedText(root.root);
const path = (testID: string) => root.root.findByProps({ testID }).props.d;
const tab = (accessibilityLabel: string) =>
  act(async () => {
    root.root.findByProps({ accessibilityLabel }).props.onPress();
  });

it('projects across the date line, preserves gaps on both charts and excludes partial laps from best pace', async () => {
  await open({
    previousRuns: [
      previous,
      { ...previous, deletedAt: previous.createdAt, distanceMeters: 5000 },
    ],
  });
  expect(text()).toContain('2,20 km');
  expect(text()).toContain('10:15');
  expect(text()).toContain('Meilleur km4′30″ /km');
  expect(text()).toContain('Plus longue sortie · Meilleure allure moyenne');
  expect(text()).toContain('Objectif 3,00 km · −800 m');
  expect(text()).toContain('Cible 5:00 /km · Moy. −0:20 /km');
  expect(text()).toContain('D+ 10 m');
  const route = path('run-route-line');
  expect(route).toMatch(/^M18\.0 80\.0L.*M.*L302\.0 80\.0$/);
  await tab('Allure');
  expect(path('run-pace-line').match(/M/g)).toHaveLength(2);
  expect(path('run-pace-target')).not.toMatch(/NaN|Infinity/);
  const chart = root.root.findByProps({ testID: 'run-pace-chart' });
  await act(async () =>
    chart.props.onPress({ nativeEvent: { locationX: 280 } }),
  );
  expect(chart.props.accessibilityValue.text).toBe('10:15 · 3:45 /km');
  await act(async () =>
    chart.props.onAccessibilityAction({
      nativeEvent: { actionName: 'decrement' },
    }),
  );
  expect(chart.props.accessibilityValue.text).not.toContain('10:15');
  await tab('Passages');
  expect(text()).toContain('Km 2 ★4:30');
  expect(text()).toContain('200 m0:45');
});

it('loads the native map only on request, preserving segments and markers', async () => {
  await open();
  expect(root.root.findAllByType(MapView)).toHaveLength(0);
  const toggle = () =>
    act(async () => {
      root.root.findByProps({ testID: 'run-map-toggle' }).props.onPress();
    });
  await toggle();
  const view = root.root.findByType(MapView);
  expect(view.props.initialRegion.longitudeDelta).toBeLessThan(1);
  expect(view.props.showsUserLocation).toBe(false);
  expect(
    view.findAllByType(Polyline).map((line) => line.props.coordinates.length),
  ).toEqual([2, 3]);
  expect(view.findAllByType(Marker).map((pin) => pin.props.title)).toEqual([
    'Départ',
    'Arrivée',
  ]);
  await toggle();
  expect(root.root.findAllByType(MapView)).toHaveLength(0);
  expect(path('run-route-line')).toContain('L');
});

it('uses miles, feet and total planned time including recovery', async () => {
  await open({
    locale: 'en',
    unit: 'mi',
    plan: {
      ...plan,
      repeats: 2,
      recovery: 60,
      target: { seconds: 240 },
      warmup: 60,
    },
  });
  expect(text()).toContain('1.37 mi');
  expect(text()).toContain('Best mile7′45″ /mi');
  expect(text()).toContain('Gain 33 ft');
  expect(text()).toContain('Goal 10:00 · +0:15');
  expect(text()).not.toContain('Longest run');
  await tab('Splits');
  expect(text()).toContain('Mi 1 ★');
  expect(text()).toContain('0.37 mi');
});

it('does not count warm-up metres as completed intervals or invent a pace curve for short outings', async () => {
  await open({
    track: {
      meters: 10,
      gain: null,
      points: [
        track.points[0]!,
        { latitude: 0, longitude: 179.991, elapsedMs: 3000, meters: 10 },
      ],
    },
    elapsedSeconds: 3,
    plan: { ...plan, repeats: 2, recovery: 20, target: { meters: 5 } },
  });
  expect(text()).toContain('Objectif 2 × 5 m + 0:20');
  expect(text()).not.toContain('Atteint');
  expect(text()).not.toContain('Meilleur km');
  expect(text()).toContain('D+ —');
  await tab('Allure');
  expect(text()).toContain('Pas assez de mesures');
});

it('keeps the final whole lap even when elapsed seconds were rounded down', async () => {
  await open({
    elapsedSeconds: 299,
    track: { meters: 1000, gain: 0, points: track.points.slice(0, 2) },
  });
  await tab('Passages');
  expect(text()).toContain('Km 1 ★5:00');
});
