import { describe, expect, it, vi } from 'vitest';
import { canonicalFoodInput, setup } from './helpers/database';
import { OpenFoodFactsProvider } from '../src/features/nutrition/providers/openFoodFacts';
import {
  buildFoodQuery,
  foodMatchScore,
  indexFoodText,
} from '../src/features/nutrition/providers/matching';
import { lookupBarcode, searchFoods } from '../src/services/foodCatalog';
import {
  searchFoodCache,
  upsertFoodCachePage,
} from '../src/services/foodCache';

describe('French food search', () => {
  it('handles ligatures, plurals, elisions, compound brands and reordered prefixes', () => {
    const index = indexFoodText({
      name: 'Œuf de poule',
      brand: 'Ferme d’Été',
      aliases: ['Egg'],
    });
    const score = (text: string) => foodMatchScore(index, buildFoodQuery(text));
    expect(score('oeuf de poule')).toBeGreaterThan(score('oeu'));
    expect(score('poule oeufs')).toBeGreaterThan(0);
    expect(score('été ferm OEUFS')).toBeGreaterThan(0);
    expect(score('egg ferme')).toBeGreaterThan(0);
    expect(score('ferme d ete')).toBeGreaterThan(score('ferme'));
    expect(score('ferme beurre')).toBe(0);
  });

  it('offers familiar portions on opening and keeps personalized foods first', async () => {
    const initial = await searchFoods({ query: '', limit: 6, country: 'fr' });
    expect(initial.items.map(({ food }) => food.externalId)).toEqual(
      expect.arrayContaining([
        'banana',
        'whole-egg',
        'chicken-breast-cooked',
        'skyr-plain',
      ]),
    );
    const personal = await searchFoods({
      query: '',
      limit: 1,
      favoriteKeys: ['internal:avocado'],
    });
    expect(personal.items[0]?.food.externalId).toBe('avocado');
    const firstLetter = await searchFoods({ query: 'p', country: 'fr' });
    expect(firstLetter.items[0]?.food.externalId).toBe('apple');
    const generic = await searchFoods({ query: 'skyr', country: 'fr' });
    expect(
      generic.items.some(({ food }) => food.externalId === 'skyr-plain'),
    ).toBe(true);
    expect(
      generic.items.some(({ food }) => food.provider === 'OPEN_FOOD_FACTS'),
    ).toBe(true);
  });

  it.each(['', 'p', 'poisson', 'lait'])(
    'keeps pages past the first fifty records stable for "%s"',
    async (query) => {
      const keys: string[] = [];
      for (let offset = 0; offset < 100; offset += 20) {
        const page = await searchFoods({
          query,
          offset,
          limit: 20,
          country: 'fr',
        });
        expect(page.hasMore).toBe(true);
        keys.push(...page.items.map(({ foodKey }) => foodKey));
      }
      const all = await searchFoods({ query, limit: 100, country: 'fr' });
      expect(new Set(keys).size).toBe(100);
      expect(keys).toEqual(all.items.map(({ foodKey }) => foodKey));
    },
  );

  it('ranks cached products before limiting them and matches custom products with the same terms', async () => {
    const s = await setup();
    try {
      const common = {
        brand: 'Laitière du Nord',
        aliases: ['Cacao'],
        name: 'Crème',
      };
      const foods = Array.from({ length: 60 }, (_, i) =>
        canonicalFoodInput({
          ...common,
          name: 'Crème vanillée ' + i,
          provider: 'OPEN_FOOD_FACTS',
        }),
      );
      foods.push(
        canonicalFoodInput({
          ...common,
          provider: 'OPEN_FOOD_FACTS',
          qualityScore: 60,
        }),
      );
      await upsertFoodCachePage(s.db, foods);
      const [hit] = await searchFoodCache(s.db, 'creme', 1);
      expect(hit?.food.name).toBe('Crème');
      const [alias] = await searchFoodCache(s.db, 'nord cacao laitier', 1);
      expect(alias?.food.brand).toBe(common.brand);
      await s.nutritionCore.createUserFood({
        ...common,
        nutrients: foods[0]!.nutrients,
      });
      const result = await s.nutritionCore.searchFoods({
        query: 'nord cremes laitier',
        includeRemote: false,
        isOnline: () => false,
      });
      expect(result.items[0]?.food.provider).toBe('CUSTOM');
      expect(result.items.some((item) => item.fromCache)).toBe(true);
    } finally {
      s.close();
    }
  });

  it('finds the bundled EAN-13 for a UPC-A scan without changing the scanned code', async () => {
    const result = await lookupBarcode('037600106009', {
      country: 'fr',
      isOnline: () => false,
    });
    expect(result).toMatchObject({
      barcode: '037600106009',
      source: 'OPEN_FOOD_FACTS',
      food: { brand: 'Skippy', barcode: '0037600106009' },
    });
  });

  it.each([
    ['037600106009', '0037600106009'],
    ['0037600106009', '037600106009'],
  ])(
    'looks up %s using cached %s, keeping custom foods first',
    async (scan, stored) => {
      const s = await setup();
      try {
        const food = canonicalFoodInput({
          provider: 'OPEN_FOOD_FACTS',
          externalId: stored,
          barcode: stored,
        });
        await upsertFoodCachePage(s.db, [food], { now: s.clock.value });
        const lookup = () =>
          s.nutritionCore.lookupBarcode(scan, { country: 'fr' });
        expect(await lookup()).toMatchObject({
          barcode: scan,
          source: 'CACHE',
          stale: false,
          food: { barcode: stored },
        });
        await s.nutritionCore.createUserFood({
          name: 'Mon produit',
          barcode: stored,
          nutrients: food.nutrients,
        });
        expect(await lookup()).toMatchObject({
          barcode: scan,
          source: 'CUSTOM',
          food: { barcode: stored, name: 'Mon produit' },
        });
      } finally {
        s.close();
      }
    },
  );

  it('only retries an equivalent code after a remote miss, not a rate limit', async () => {
    const provider = new OpenFoodFactsProvider();
    const scan = '037600106009';
    const stored = '0037600106009';
    const remote = vi
      .spyOn(provider, 'lookupBarcode')
      .mockResolvedValueOnce({
        provider: provider.id,
        status: 'OK',
        data: null,
      })
      .mockResolvedValueOnce({
        provider: provider.id,
        status: 'OK',
        data: canonicalFoodInput({ barcode: stored, provider: provider.id }),
      })
      .mockResolvedValueOnce({
        provider: provider.id,
        status: 'RATE_LIMITED',
        data: null,
      });
    const options = { remoteProviders: [provider] };
    expect((await lookupBarcode(scan, options)).food?.barcode).toBe(stored);
    expect((await lookupBarcode(scan, options)).food).toBeNull();
    expect(remote.mock.calls.map(([code]) => code)).toEqual([
      scan,
      stored,
      scan,
    ]);
  });

  it('finds a branded product offline by name or barcode, then prefers a fresh hit and its cached copy', async () => {
    const s = await setup();
    try {
      const params = {
        country: 'fr',
        query: 'danone skyr',
        now: () => s.clock.value,
        cacheDb: s.db,
      };
      const offline = await searchFoods({ ...params, isOnline: () => false });
      const bundled = offline.items.find(
        ({ food }) =>
          food.provider === 'OPEN_FOOD_FACTS' &&
          food.brand === 'Danone' &&
          food.barcode,
      )!.food;
      const barcode = bundled.barcode!;
      const scan = await lookupBarcode(barcode, {
        country: 'fr',
        isOnline: () => false,
      });
      expect(scan.food?.externalId).toBe(bundled.externalId);
      const provider = new OpenFoodFactsProvider();
      const updated = { ...bundled, name: 'Skyr actualisé' };
      const search = vi.spyOn(provider, 'search').mockResolvedValue({
        provider: provider.id,
        status: 'OK',
        data: [updated],
      });
      const online = await searchFoods({
        ...params,
        remoteProviders: [provider],
      });
      expect(search).toHaveBeenCalledWith(
        params.query,
        expect.objectContaining({ country: 'fr' }),
      );
      const sameBarcode = online.items.filter(
        ({ food }) => food.barcode === barcode,
      );
      expect(sameBarcode).toHaveLength(1);
      expect(sameBarcode[0]).toMatchObject({
        fromCache: false,
        food: { name: updated.name },
      });
      const cached = await searchFoods({
        ...params,
        query: 'skyr danone',
        includeRemote: false,
      });
      expect(
        cached.items.find(({ food }) => food.barcode === barcode),
      ).toMatchObject({
        fromCache: true,
        food: { name: updated.name },
      });
      expect((await lookupBarcode(barcode, params)).source).toBe('CACHE');
    } finally {
      s.close();
    }
  });
});
