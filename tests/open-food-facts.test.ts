import { describe, expect, it, vi } from 'vitest';
import { searchFoods } from '../src/services/foodCatalog';
import {
  OPEN_FOOD_FACTS_BASE_URL,
  OPEN_FOOD_FACTS_FR_BASE_URL,
  OPEN_FOOD_FACTS_SEARCH_URL,
  OpenFoodFactsProvider,
} from '../src/features/nutrition/providers/openFoodFacts';

const skyr = {
  code: '3033492056603',
  lang: 'en',
  product_name: 'Plain skyr',
  product_name_fr: 'Skyr nature',
  categories: ['en:dairies'],
  countries: ['en:belgium', 'en:france'],
  brands: ['xx:danone'],
  allergens: ['en:milk'],
  labels: ['fr:triman'],
  serving_quantity: 120,
  serving_quantity_unit: 'g',
  nutriments: {
    'energy-kcal_100g': 57.5,
    proteins_100g: 10,
    carbohydrates_100g: 3.9,
    fat_100g: 0.2,
  },
};

function providerWithHits(hits: unknown[]) {
  const fetchFn = vi.fn(async (_url: string) => Response.json({ hits }));
  const provider = new OpenFoodFactsProvider({ fetchFn });
  return { provider, fetchFn };
}

describe('Open Food Facts full-text and brand search', () => {
  it('keeps an online next page even when some hits were unusable', async () => {
    const { provider, fetchFn } = providerWithHits([
      skyr,
      ...Array(19).fill({}),
    ]);
    const options = {
      query: 'skyr danone',
      remoteProviders: [provider],
      includeRemote: true,
    };
    const first = await searchFoods(options);
    expect(first.hasMore).toBe(true);
    expect(first.nextRemoteOffset).toBe(20);
    fetchFn.mockResolvedValueOnce(Response.json({ hits: [skyr] }));
    const next = await searchFoods({
      ...options,
      remoteOffset: first.nextRemoteOffset,
    });
    expect(next.nextRemoteOffset).toBeUndefined();
    expect(new URL(fetchFn.mock.calls[1]![0]).searchParams.get('page')).toBe(
      '2',
    );
  });

  it('searches names and brand IDs together in one request, with French names, tags and serving data', async () => {
    const { provider, fetchFn } = providerWithHits([skyr]);
    const result = await provider.search('Skyr Danone', {
      country: 'FR',
      language: 'fr-FR',
      limit: 20,
      offset: 20,
    });
    expect(fetchFn).toHaveBeenCalledOnce();
    const url = new URL(fetchFn.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe(OPEN_FOOD_FACTS_SEARCH_URL);
    expect(url.searchParams.get('langs')).toBe('fr');
    expect(url.searchParams.get('page_size')).toBe('20');
    expect(url.searchParams.get('page')).toBe('2');
    const q = url.searchParams.get('q');
    expect(q).toContain('skyr OR');
    expect(q).toContain('brands:"xx:danone"');
    expect(q).toContain('countries:"en:france"');
    expect(result.status).toBe('OK');
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      name: 'Skyr nature',
      language: 'fr',
      brand: 'Danone',
      category: 'dairies',
      country: 'france',
      allergens: ['milk'],
      dietaryTags: ['triman'],
      barcode: skyr.code,
      qualityLabel: 'COMMUNITY',
      verifiedSource: false,
      nutrients: { energy_kcal: { value: 57.5 }, protein: { value: 10 } },
    });
    expect(result.data[0]?.servings[0]?.gramWeight).toBe(120);
    expect(result.data[0]?.nutrients.fiber).toBeUndefined();
  });

  it.each(['La Laitière', 'La Laitière vanille', 'vanille La Laitière'])(
    'recognizes the requested brand in multiple brands for %s',
    async (query) => {
      const { provider, fetchFn } = providerWithHits([
        {
          ...skyr,
          product_name_fr: 'Yaourt vanille',
          brands: ['xx:nestle', 'xx:La Laitière'],
        },
      ]);
      const result = await provider.search(query);
      const q = new URL(fetchFn.mock.calls[0]![0]).searchParams.get('q');
      expect(q).toContain('brands:"xx:la-laitiere"');
      expect(q).toContain('brands:"xx:La Laitière"');
      expect(result.data[0]?.brand).toBe('La Laitière');
      expect(result.data[0]?.aliases).toContain('Nestle');
    },
  );

  it('keeps French contractions and user punctuation out of the query syntax', async () => {
    const { provider, fetchFn } = providerWithHits([]);
    await provider.search('Flocons d’avoine Quaker + "test":*');
    const q = new URL(fetchFn.mock.calls[0]![0]).searchParams.get('q');
    expect(q).toContain('flocons OR');
    expect(q).toContain('avoine OR');
    expect(q).toContain('brands:"xx:quaker"');
    expect(q).not.toContain('(d OR');
    expect(q).not.toContain('"test":*');
  });

  it('skips malformed, obsolete, inconsistent or incomplete hits while preserving real zeroes and converting kJ', async () => {
    const { provider } = providerWithHits([
      null,
      { code: 123 },
      { ...skyr, obsolete: true },
      { ...skyr, nutriments: { ...skyr.nutriments, fat_100g: '  ' } },
      { ...skyr, nutriments: { ...skyr.nutriments, proteins_100g: 150 } },
      { ...skyr, nutriments: { ...skyr.nutriments, 'energy-kcal_100g': 900 } },
      {
        ...skyr,
        product_name_fr: 'Skyr à boire',
        serving_quantity_unit: 'ml',
        nutriments: {
          'energy-kj_100g': 167.36,
          carbohydrates_100g: 0,
          fat_100g: 0,
          proteins_100g: '10',
        },
      },
    ]);
    const result = await provider.search('skyr');
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.baseUnit).toBe('ml');
    expect(result.data[0]?.nutrients.energy_kcal?.value).toBeCloseTo(40);
    expect(result.data[0]?.nutrients.fat?.value).toBe(0);
  });

  it('skips empty, cancelled and offline requests, reporting a malformed response as unavailable', async () => {
    const fetchFn = vi.fn(async () => Response.json({ hits: 'not an array' }));
    const provider = new OpenFoodFactsProvider({ fetchFn });
    const offline = new OpenFoodFactsProvider({
      fetchFn,
      isOnline: () => false,
    });
    await provider.search('  * ');
    await provider.search('skyr', { signal: AbortSignal.abort() });
    expect((await offline.search('skyr')).status).toBe('OFFLINE');
    expect(fetchFn).not.toHaveBeenCalled();
    expect((await provider.search('skyr')).status).toBe('UNAVAILABLE');
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('limits searches per rolling minute and honors server backoff', async () => {
    let ms = Date.now();
    const fetchFn = vi.fn(async () => Response.json({ hits: [] }));
    const provider = new OpenFoodFactsProvider({
      fetchFn,
      now: () => new Date(ms).toISOString(),
    });
    for (let i = 0; i < 10; i++) await provider.search('skyr ' + i);
    expect((await provider.search('avoine')).status).toBe('RATE_LIMITED');
    expect(fetchFn).toHaveBeenCalledTimes(10);
    ms += 60_001;
    fetchFn.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'Retry-After': '90' } }),
    );
    expect((await provider.search('avoine')).status).toBe('RATE_LIMITED');
    ms += 70_000;
    expect((await provider.search('biscuit')).status).toBe('RATE_LIMITED');
    expect(fetchFn).toHaveBeenCalledTimes(11);
    ms += 20_001;
    expect((await provider.search('biscuit')).status).toBe('OK');
  });

  it('keeps barcode v2 lookup in France with world fallback, independent of the text search API', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.startsWith(OPEN_FOOD_FACTS_FR_BASE_URL)
        ? new Response(null, { status: 404 })
        : Response.json({
            status: 1,
            product: { ...skyr, brands: 'Danone, Other' },
          }),
    );
    const provider = new OpenFoodFactsProvider({ fetchFn });
    const result = await provider.lookupBarcode(skyr.code, { language: 'fr' });
    expect(result.data?.brand).toBe('Danone');
    expect(fetchFn.mock.calls.map(([url]) => url.split('?')[0])).toEqual(
      [OPEN_FOOD_FACTS_FR_BASE_URL, OPEN_FOOD_FACTS_BASE_URL].map(
        (host) => `${host}/api/v2/product/${skyr.code}.json`,
      ),
    );
  });
});
