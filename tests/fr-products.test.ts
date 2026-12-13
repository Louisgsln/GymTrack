import { expect, it } from 'vitest';
import data from '../src/data/off-fr.json';
import { searchFrProducts } from '../src/features/nutrition/providers/frProducts';

it('keeps the compact French catalogue aligned with all barcode keys', () => {
  const keys = data.index.split('\n');
  const rows = data.rowsAscii.split('\n');
  expect(rows).toHaveLength(data.count);
  expect(keys).toHaveLength(rows.length);
  expect(data.count).toBeGreaterThanOrEqual(30_000);
  expect(data.rowsAscii).not.toMatch(/[^\x00-\x7f]/);
  expect(
    rows.every(
      (row, i) =>
        / \d{8,14}$/.test(keys[i]!) &&
        decodeURIComponent(row).split('|').length === 12,
    ),
  ).toBe(true);
});

it('preserves literal percent signs, accents, aliases and offline barcode results', () => {
  expect(searchFrProducts('3480341000674', 1)[0]).toMatchObject({
    name: 'Carré frais 0% 200g',
    brand: 'Elle & Vire',
    barcode: '3480341000674',
  });
  expect(searchFrProducts('ricore nestle', 10)).toContainEqual(
    expect.objectContaining({
      barcode: '3033710073467',
      name: expect.stringContaining('Chicorée'),
    }),
  );
});
