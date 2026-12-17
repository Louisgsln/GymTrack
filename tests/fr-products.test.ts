import { expect, it } from 'vitest';
import compressedData from '../src/data/off-fr.json';
import { searchFrProducts } from '../src/features/nutrition/providers/frProducts';
import { decodeDeflatedJson } from '../src/utils/compressedData';

const data = decodeDeflatedJson<{
  source: string;
  date: string;
  count: number;
  rowsAscii: string;
}>(compressedData.d);

it('keeps the compact French catalogue aligned with all barcode keys', () => {
  expect('index' in data).toBe(false);
  const rows = data.rowsAscii.split('\n');
  expect(rows).toHaveLength(data.count);
  expect(data.count).toBeGreaterThanOrEqual(30_000);
  expect(data.rowsAscii).not.toMatch(/[^\x00-\x7f]/);
  expect(
    rows.every(
      (row) =>
        /^\d{8,14}\|/.test(row) &&
        decodeURIComponent(row).split('|').length === 13,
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
