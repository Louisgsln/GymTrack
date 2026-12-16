import { describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import { fontFace, splitMeasurements } from '../src/theme/typography';
import { mealSlotLabel } from '../src/services/mealSlots';
import { measurementLabel } from '../src/features/progress/body';
import { tNutrition } from '../src/i18n/nutritionCore';
import { tProgress } from '../src/i18n/progress';

describe('GymTrack shortcuts', () => {
  it.each([
    ['gymtrack://today', '/'],
    ['gymtrack://train?action=resume', '/train'],
    ['gymtrack://workout/abc', '/train?entityId=abc'],
    [
      'gymtrack://diary/entry-42?date=2026-09-15',
      '/diary?date=2026-09-15&entityId=entry-42',
    ],
    ['gymtrack://account/register', '/account/register'],
    ['https://gymtrack.app/account/register', '/account/register'],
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
    [
      'gymtrack://progress?section=invalid&date=2026-02-31&extra=drop',
      '/progress',
    ],
    [
      'gymtrack://meal-plan/plan-1?date=2026-09-15',
      '/meal-plan?date=2026-09-15&entityId=plan-1',
    ],
    ['/notifications', '/notifications'],
  ])('opens %s during cold and warm starts', (path, expected) => {
    for (const initial of [true, false])
      expect(redirectSystemPath({ path, initial })).toBe(expected);
  });
});
describe('Cime measurement typography', () => {
  it('preserves local decimal separators, units and natural-language words', () => {
    const text = 'Charge 82,5 kg · 01:24 · B12';
    const runs = splitMeasurements(text);
    expect(runs.map((r) => r.text).join('')).toBe(text);
    expect(runs.filter((r) => r.numeric).map((r) => r.text)).toEqual([
      '82,5',
      '01:24',
    ]);
    expect(fontFace(400)).toBe('DMSans-Regular');
    expect(fontFace(400, true)).toBe('Manrope-Bold');
    expect(fontFace(600, true)).toBe('Manrope-Bold');
    expect(fontFace(600)).toBe('Manrope-Bold');
    expect(fontFace(800)).toBe('Manrope-Bold');
  });
});

describe('Dashboard localization', () => {
  it('displays existing default labels in the selected language and preserves custom labels', () => {
    const breakfast = { key: 'BREAKFAST', label: 'Breakfast', isDefault: true };
    expect(mealSlotLabel(breakfast, 'fr')).toBe('Petit-déjeuner');
    expect(mealSlotLabel({ ...breakfast, label: 'Petit-déjeuner' }, 'en')).toBe(
      'Breakfast',
    );
    expect(mealSlotLabel({ ...breakfast, label: 'Avant séance' }, 'fr')).toBe(
      'Avant séance',
    );
    expect(mealSlotLabel({ ...breakfast, isDefault: false }, 'fr')).toBe(
      'Breakfast',
    );
    const waist = { key: 'waist', label: 'Waist', isDefault: true };
    expect(measurementLabel(waist, 'fr')).toBe('Tour de taille');
    expect(
      measurementLabel({ ...waist, label: 'Taille au réveil' }, 'en'),
    ).toBe('Taille au réveil');
  });

  it('uses the singular and plural forms of each language for real counts', () => {
    expect(tNutrition('fr', 'nutrition.diary.entriesCount', { count: 0 })).toBe(
      '0 entrée',
    );
    expect(tNutrition('en', 'nutrition.diary.entriesCount', { count: 0 })).toBe(
      '0 entries',
    );
    expect(tNutrition('en', 'nutrition.diary.entriesCount', { count: 1 })).toBe(
      '1 entry',
    );
    expect(
      tProgress('fr', 'progress.overview.workoutsCount', { count: 2 }),
    ).toBe('2 séances terminées');
  });
});
