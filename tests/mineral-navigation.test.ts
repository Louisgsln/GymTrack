import { describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import { fontFace, splitMeasurements } from '../src/theme/typography';

describe('GymTrack shortcuts', () => {
  it.each([
    ['gymtrack://today', '/'],
    ['gymtrack://train?action=resume', '/train'],
    ['gymtrack://workout/abc', '/train'],
    [
      'gymtrack://diary?date=2026-02-31&action=barcode',
      '/diary?action=barcode',
    ],
    [
      'https://gymtrack.app/diary?date=2026-02-28&action=quick-add',
      '/diary?date=2026-02-28&action=quick-add',
    ],
    ['/today?action=log-water', '/progress?section=water'],
    ['gymtrack://profile', '/profile'],
    ['gymtrack://plan', '/plan'],
    ['gymtrack://progress?section=activity', '/progress?section=activity'],
    ['/notifications', '/notifications'],
  ])('opens %s during cold and warm starts', (path, expected) => {
    for (const initial of [true, false])
      expect(redirectSystemPath({ path, initial })).toBe(expected);
  });
});
describe('Minéral measurement typography', () => {
  it('preserves local decimal separators, units and natural-language words', () => {
    const text = 'Charge 82,5 kg · 01:24 · B12';
    const runs = splitMeasurements(text);
    expect(runs.map((r) => r.text).join('')).toBe(text);
    expect(runs.filter((r) => r.numeric).map((r) => r.text)).toEqual([
      '82,5',
      '01:24',
    ]);
    expect(fontFace(600, true)).toBe('IBMPlexMono-SemiBold');
    expect(fontFace(600)).toBe('InstrumentSans-SemiBold');
  });
});
