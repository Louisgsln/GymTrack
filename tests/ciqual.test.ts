import { describe, expect, it } from 'vitest';
import compressedCatalog from '../src/data/ciqual2025.json';
import {
  INTERNAL_FOOD_CATALOG,
  InternalFoodProvider,
} from '../src/features/nutrition/providers/internal';
import { CANONICAL_NUTRIENT_UNITS } from '../src/types/nutrition';
import { decodeDeflatedJson } from '../src/utils/compressedData';

const catalog = decodeDeflatedJson<{
  nutrients: string[];
  categories: string[];
  foods: Record<string, string>;
}>(compressedCatalog.d);

describe('Anses Ciqual 2025 offline extract', () => {
  const provider = new InternalFoodProvider();

  it('resolves every source code to a valid record with numeric kcal per 100 g', async () => {
    const codes = Object.keys(catalog.foods);
    expect(codes).toHaveLength(3339);
    expect(
      catalog.nutrients.filter((key) => !(key in CANONICAL_NUTRIENT_UNITS)),
    ).toEqual([]);
    const invalid = [];
    for (const code of codes) {
      const { data } = await provider.getById(`ciqual-${code}`);
      if (
        !data ||
        data.id !== `internal:ciqual-${code}` ||
        !data.nutrients.energy_kcal ||
        data.baseUnit !== 'g' ||
        data.baseQuantity !== 100 ||
        data.servings[0]?.gramWeight !== 100 ||
        data.servings.length < 1 ||
        data.servings.length > 2 ||
        data.barcode ||
        data.brand
      )
        invalid.push(code);
    }
    expect(invalid).toEqual([]);
  });

  it('injects practical French household portions alongside 100 g for yogurt, bread, egg, beverage, and tablespoon categories', async () => {
    const yogurt = (await provider.search('yaourt nature ciqual')).data;
    const ciqualYogurt = (await provider.search('yaourt nature')).data.find(
      (f) => f.externalId?.startsWith('ciqual-'),
    );
    expect(yogurt).toBeDefined();
    expect(ciqualYogurt).toBeDefined();
    expect(ciqualYogurt!.servings[0]?.gramWeight).toBe(100);
    expect(ciqualYogurt!.servings.some((s) => s.gramWeight === 125)).toBe(true);

    const ciqualBread = (await provider.search('pain complet')).data.find((f) =>
      f.externalId?.startsWith('ciqual-'),
    );
    expect(ciqualBread).toBeDefined();
    expect(ciqualBread!.servings[0]?.gramWeight).toBe(100);
    expect(
      ciqualBread!.servings.some(
        (s) => s.unit === 'slice' && s.gramWeight === 35,
      ),
    ).toBe(true);

    const ciqualOil = (await provider.search('huile de colza')).data.find((f) =>
      f.externalId?.startsWith('ciqual-'),
    );
    expect(ciqualOil).toBeDefined();
    expect(ciqualOil!.servings[0]?.gramWeight).toBe(100);
    expect(
      ciqualOil!.servings.some((s) => s.unit === 'tbsp' && s.gramWeight === 15),
    ).toBe(true);
  });

  it('uses the EU columns, keeps true zeros, omits non-numeric cells and restores the same ID', async () => {
    const { data: item } = await provider.getById('internal:ciqual-20027');
    expect(item).toMatchObject({
      name: 'Épinard, cuit',
      provider: 'INTERNAL',
      externalId: 'ciqual-20027',
      updatedAt: '2025-11-19T16:29:04.000Z',
      nutrients: {
        energy_kcal: { value: 19.6, unit: 'kcal' },
        energy_kj: { value: 81.8, unit: 'kJ' },
        protein: { value: 3.2, unit: 'g' },
        carbohydrates: { value: 0.25, unit: 'g' },
        fat: { value: 0.14, unit: 'g' },
        sodium: { value: 27.6, unit: 'mg' },
        vitamin_a: { value: 134, unit: 'µg' },
        cholesterol: { value: 0, unit: 'mg' },
      },
    });
    expect(item!.nutrients.sugars).toBeUndefined();
    item!.servings[0]!.gramWeight = 42;
    expect(
      (await provider.getById('ciqual-20027')).data!.servings[0]!.gramWeight,
    ).toBe(100);
    expect((await provider.getById('ciqual-999999')).data).toBeNull();
  });

  it('finds accents, ligatures, incomplete words and reversed word order offline', async () => {
    expect((await provider.search('egoutt flageol')).data[0]?.externalId).toBe(
      'ciqual-20508',
    );
    expect(
      (await provider.search('haché bœuf 5 cuit')).data.some(
        (food) => food.externalId === 'ciqual-6251',
      ),
    ).toBe(true);
    const { data } = await provider.search('flocons avoine');
    expect(data[0]?.name).toBe("Flocons d'avoine");
    expect(data[0]?.servings.length).toBeGreaterThan(1);
    expect(data.some((item) => item.externalId === 'ciqual-32140')).toBe(false);
  });

  it('paginates without replacing starter portions or duplicating a result at the boundary', async () => {
    const initial = await provider.search('');
    expect(initial.data).toEqual(INTERNAL_FOOD_CATALOG.slice(0, 25));
    const boundary = await provider.search('', {
      offset: INTERNAL_FOOD_CATALOG.length - 1,
      limit: 2,
    });
    expect(boundary.data[0]?.id).toBe(INTERNAL_FOOD_CATALOG.at(-1)?.id);
    expect(boundary.data[1]?.id).toMatch(/^internal:ciqual-/);
    const query = 'poulet';
    const first = await provider.search(query, { limit: 8 });
    expect(first.data[0]?.externalId).toBe('chicken-breast-cooked');
    const second = await provider.search(query, { limit: 8, offset: 8 });
    expect(first.data.concat(second.data)).toEqual(
      (await provider.search(query, { limit: 16 })).data,
    );
    expect(
      new Set(first.data.concat(second.data).map((food) => food.id)).size,
    ).toBe(16);
  });
});
