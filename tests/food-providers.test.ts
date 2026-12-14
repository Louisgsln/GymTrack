import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setup, canonicalFoodInput } from './helpers/database';
import {
  buildFoodSnapshot,
  CANONICAL_NUTRIENT_UNITS,
  computeServingNutrients,
  convertMassUnit,
  convertNutrientAmount,
  getNutrientDefinition,
  getNutrientsByCategory,
  kcalToKj,
  kjToKcal,
  NUTRIENT_REGISTRY,
  saltGToSodiumMg,
  scaleNutrients,
  sodiumMgToSaltG,
} from '../src/features/nutrition/nutrients';
import {
  computeFoodQuality,
  deriveFoodQualityLabel,
} from '../src/features/nutrition/quality';
import {
  getInternalFoodCatalog,
  INTERNAL_FOOD_CATALOG,
  InternalFoodProvider,
} from '../src/features/nutrition/providers/internal';
import { CustomFoodService } from '../src/features/nutrition/providers/custom';
import {
  DEFAULT_OFF_USER_AGENT,
  mapOpenFoodFactsProduct,
  OpenFoodFactsProvider,
} from '../src/features/nutrition/providers/openFoodFacts';
import {
  mapUsdaFood,
  UsdaFoodProvider,
} from '../src/features/nutrition/providers/usda';
import {
  findCachedByBarcode,
  FoodCacheService,
  getCachedFood,
  getCacheStats,
  purgeExpiredCache,
  searchFoodCache,
  upsertFoodCache,
} from '../src/services/foodCache';
import {
  detectBarcodeFormat,
  FoodCatalogService,
  getFoodKey,
  listFoodReports,
  lookupBarcode,
  normalizeBarcode,
  normalizeFoodSearchText,
  searchFoods,
  submitFoodReport,
} from '../src/services/foodCatalog';
import { diaryEntrySchema, type Nutrients } from '../src/types/nutrition';
import { DomainError } from '../src/utils/errors';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('nutrients registry, conversions, and serving scaling (§44–§47)', () => {
  it('registers all canonical nutrient keys across energy, macro, fat_breakdown, mineral, and vitamin categories', () => {
    const canonicalKeys = Object.keys(CANONICAL_NUTRIENT_UNITS);
    expect(Object.keys(NUTRIENT_REGISTRY)).toEqual(canonicalKeys);
    expect(getNutrientDefinition('protein')?.category).toBe('macro');
    expect(getNutrientDefinition('saturated_fat')?.category).toBe(
      'fat_breakdown',
    );
    expect(getNutrientDefinition('sodium')?.category).toBe('mineral');
    expect(getNutrientDefinition('vitamin_d')?.category).toBe('vitamin');
    expect(getNutrientsByCategory('energy').map((n) => n.key)).toEqual([
      'energy_kcal',
      'energy_kj',
    ]);
    expect(getNutrientsByCategory('vitamin').length).toBeGreaterThanOrEqual(12);
  });

  it('performs lossless energy, sodium/salt, and mass conversions without rounding', () => {
    const kj = kcalToKj(100);
    expect(kj).toBeCloseTo(418.4, 10);
    expect(kjToKcal(kj)).toBeCloseTo(100, 12);

    expect(sodiumMgToSaltG(400)).toBe(1);
    expect(sodiumMgToSaltG(137)).toBe(137 / 400);
    expect(saltGToSodiumMg(1.25)).toBe(500);

    expect(convertMassUnit(1.5, 'g', 'mg')).toBe(1500);
    expect(convertMassUnit(250, 'mg', 'g')).toBe(0.25);
    expect(convertMassUnit(2, 'g', 'µg')).toBe(2_000_000);
    expect(convertMassUnit(500, 'µg', 'mg')).toBe(0.5);

    expect(convertNutrientAmount({ value: 500, unit: 'mg' }, 'g')).toEqual({
      value: 0.5,
      unit: 'g',
    });
    const convertedEnergy = convertNutrientAmount(
      { value: 100, unit: 'kcal' },
      'kJ',
    );
    expect(convertedEnergy.unit).toBe('kJ');
    expect(convertedEnergy.value).toBeCloseTo(418.4, 10);
  });

  it('throws INCOMPATIBLE_NUTRIENT_UNITS on incompatible conversions and INVALID_NUTRIENT on invalid values', () => {
    expect(() => convertMassUnit(10, 'kcal', 'g')).toThrow(DomainError);
    try {
      convertMassUnit(10, 'kcal', 'g');
    } catch (err) {
      expect((err as DomainError).code).toBe('INCOMPATIBLE_NUTRIENT_UNITS');
    }

    try {
      convertNutrientAmount({ value: 100, unit: 'mg' }, 'kcal');
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('INCOMPATIBLE_NUTRIENT_UNITS');
    }

    try {
      kcalToKj(-1);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('INVALID_NUTRIENT');
    }
  });

  it('scales nutrients accurately for fractional and custom servings while preserving unknown micros as undefined', () => {
    const food = canonicalFoodInput({
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 380, unit: 'kcal' },
        protein: { value: 14, unit: 'g' },
        carbohydrates: { value: 66, unit: 'g' },
        fat: { value: 7, unit: 'g' },
        iron: { value: 4.2, unit: 'mg' },
      },
      servings: [
        {
          id: 'bowl',
          label: '1 bowl (60 g)',
          unit: 'serving',
          amount: 1,
          gramWeight: 60,
          isDefault: true,
        },
        {
          id: '100g',
          label: '100 g',
          unit: 'g',
          amount: 100,
          gramWeight: 100,
        },
      ],
    });

    // 0.25 bowl = 15 g => factor 0.15
    const quarter = computeServingNutrients(food, 'bowl', 0.25);
    expect(quarter.factor).toBeCloseTo(0.15, 10);
    expect(quarter.grams).toBeCloseTo(15, 10);
    expect(quarter.nutrients.energy_kcal?.value).toBeCloseTo(57, 10);
    expect(quarter.nutrients.iron?.value).toBeCloseTo(0.63, 10);
    // Unknown micronutrient stays absent (never fabricated as 0)
    expect(quarter.nutrients.vitamin_d).toBeUndefined();
    expect('vitamin_d' in quarter.nutrients).toBe(false);

    // 1.5 bowls = 90 g
    const oneAndHalf = computeServingNutrients(food, 'bowl', 1.5);
    expect(oneAndHalf.grams).toBeCloseTo(90, 10);
    expect(oneAndHalf.nutrients.protein?.value).toBeCloseTo(12.6, 10);

    // Custom grams (37.5 g)
    const customGrams = computeServingNutrients(food, {
      mode: 'custom',
      unit: 'g',
      amount: 37.5,
    });
    expect(customGrams.grams).toBe(37.5);
    expect(customGrams.nutrients.energy_kcal?.value).toBeCloseTo(142.5, 10);

    // Rejects invalid serving quantities
    for (const invalidCount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      try {
        scaleNutrients(food.nutrients, invalidCount);
        expect.unreachable('should reject non-positive/non-finite factor');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe('INVALID_SERVING');
      }
      try {
        computeServingNutrients(food, 'bowl', invalidCount);
        expect.unreachable('should reject invalid servingsCount');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe('INVALID_SERVING');
      }
    }

    // Rejects incompatible custom unit (ml on g-only food)
    expect(() =>
      computeServingNutrients(food, { mode: 'custom', unit: 'ml', amount: 50 }),
    ).toThrow(DomainError);
  });

  it('builds immutable FoodSnapshot compatible with FoodDiaryEntry', () => {
    const food = canonicalFoodInput({
      name: 'Greek Yogurt',
      brand: 'Alpine',
      nutrients: {
        energy_kcal: { value: 60, unit: 'kcal' },
        protein: { value: 10, unit: 'g' },
        carbohydrates: { value: 4, unit: 'g' },
        fat: { value: 0.4, unit: 'g' },
        calcium: { value: 110, unit: 'mg' },
      },
      servings: [
        {
          id: 'pot',
          label: '1 pot (150 g)',
          unit: 'serving',
          amount: 1,
          gramWeight: 150,
          isDefault: true,
        },
      ],
    });

    const built = buildFoodSnapshot(food, 'pot', 0.5);
    // Mutating original food afterward must not affect snapshot
    food.nutrients.energy_kcal = { value: 999, unit: 'kcal' };

    expect(built.snapshot.calories).toBe(45);
    expect(built.snapshot.protein).toBe(7.5);
    expect(built.snapshot.nutrientValues?.calciumMg).toBe(82.5);
    expect(built.snapshot.nutrientValues?.vitaminDMcg).toBeUndefined();
    expect(built.snapshot.fiberG).toBeUndefined();

    // Verify compatibility with FoodDiaryEntry schema
    const entry = diaryEntrySchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      ownerId: '22222222-2222-4222-8222-222222222222',
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      diaryDate: '2026-09-05',
      meal: 'Breakfast',
      name: food.name,
      grams: built.grams,
      source: 'PROVIDER',
      foodId: food.id,
      nutrients: built.nutrients,
      loggedAt: '2026-09-05T12:00:00.000Z',
      deletedAt: null,
      servingId: built.serving.id,
      servings: built.servingsCount,
      servingDescription: built.servingDescription,
      foodProvider: food.provider,
      foodSnapshot: built.snapshot,
    });
    expect(entry.foodSnapshot?.calories).toBe(45);
  });
});

describe('food quality scoring and plausibility warnings (§59)', () => {
  it('assigns honest source labels and detects plausibility anomalies without blocking', () => {
    expect(deriveFoodQualityLabel('USDA', true)).toBe('VERIFIED');
    expect(deriveFoodQualityLabel('USDA', false)).toBe('TRUSTED');
    expect(deriveFoodQualityLabel('INTERNAL', true)).toBe('VERIFIED');
    expect(deriveFoodQualityLabel('OPEN_FOOD_FACTS', true)).toBe('COMMUNITY');
    expect(deriveFoodQualityLabel('CUSTOM', true)).toBe('PERSONAL');

    const clean = computeFoodQuality({
      provider: 'USDA',
      verifiedSource: true,
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 165, unit: 'kcal' },
        protein: { value: 31, unit: 'g' },
        carbohydrates: { value: 0, unit: 'g' },
        fat: { value: 3.6, unit: 'g' },
        sodium: { value: 74, unit: 'mg' },
        potassium: { value: 256, unit: 'mg' },
        iron: { value: 1.0, unit: 'mg' },
      },
      servings: [
        { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
        {
          id: 'piece',
          label: '1 breast',
          unit: 'piece',
          amount: 1,
          gramWeight: 150,
        },
      ],
    });
    expect(clean.label).toBe('VERIFIED');
    expect(clean.warnings).toEqual([]);
    expect(clean.score).toBeGreaterThanOrEqual(90);

    const anomalous = computeFoodQuality({
      provider: 'OPEN_FOOD_FACTS',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 50, unit: 'kcal' }, // wildly off vs macros
        protein: { value: 50, unit: 'g' },
        carbohydrates: { value: 50, unit: 'g' },
        fat: { value: 30, unit: 'g' }, // total 130g > 110g
        saturated_fat: { value: 40, unit: 'g' }, // > fat
        sugars: { value: 60, unit: 'g' }, // > carbs
        sodium: { value: 200, unit: 'mg' },
        salt: { value: 4, unit: 'g' }, // mismatch vs 0.5g expected
      },
      servings: [
        { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
      ],
    });
    expect(anomalous.label).toBe('COMMUNITY');
    expect(anomalous.warnings).toContain('ATWATER_ENERGY_MISMATCH');
    expect(anomalous.warnings).toContain('MACROS_EXCEED_BASE_QUANTITY');
    expect(anomalous.warnings).toContain('SATURATED_FAT_EXCEEDS_FAT');
    expect(anomalous.warnings).toContain('SUGARS_EXCEED_CARBS');
    expect(anomalous.warnings).toContain('SODIUM_SALT_MISMATCH');
    expect(anomalous.score).toBeLessThan(clean.score);
    expect(anomalous.score).toBeGreaterThanOrEqual(0);
  });
});

describe('internal starter food catalog (§48–§49)', () => {
  it('provides 25+ verified bilingual original foods with zero quality anomalies', async () => {
    expect(INTERNAL_FOOD_CATALOG.length).toBeGreaterThanOrEqual(25);
    const ids = new Set<string>();
    for (const item of INTERNAL_FOOD_CATALOG) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.provider).toBe('INTERNAL');
      expect(item.qualityLabel).toBe('VERIFIED');
      expect(item.servings.length).toBeGreaterThanOrEqual(2);
      const assessment = computeFoodQuality(item);
      expect(assessment.warnings).toEqual([]);
      expect(assessment.score).toBeGreaterThanOrEqual(85);
    }

    // Defensive clone check
    const copy = getInternalFoodCatalog();
    copy[0]!.name = 'Mutated';
    expect(INTERNAL_FOOD_CATALOG[0]!.name).not.toBe('Mutated');

    const provider = new InternalFoodProvider();
    const frSearch = await provider.search('flocons d avoine');
    expect(frSearch.status).toBe('OK');
    expect(frSearch.data.some((f) => f.externalId === 'rolled-oats')).toBe(
      true,
    );

    const enSearch = await provider.search('chicken');
    expect(
      enSearch.data.some((f) => f.externalId === 'chicken-breast-cooked'),
    ).toBe(true);
  });
});

describe('custom user foods CRUD, barcode, outbox, and SQLite reopen persistence (§58, §69)', () => {
  it('creates, updates, searches, archives, deletes, and persists custom foods across DB reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-food-'));
    const dbPath = join(dir, 'nutrition.db');
    let createdId = '';
    try {
      const s1 = await setup(dbPath);
      const ownerId = s1.ownerId;
      const custom = new CustomFoodService(s1.repo);

      const created = await custom.createUserFood({
        name: 'Granola Maison',
        brand: 'Cuisine',
        barcode: '4006-3813-3393-1',
        nutrients: {
          energy_kcal: { value: 440, unit: 'kcal' },
          protein: { value: 12, unit: 'g' },
          carbohydrates: { value: 58, unit: 'g' },
          fat: { value: 16, unit: 'g' },
          fiber: { value: 8, unit: 'g' },
        },
        servings: [
          {
            id: 'bowl',
            label: '1 bowl (45 g)',
            unit: 'serving',
            amount: 1,
            gramWeight: 45,
            isDefault: true,
          },
          {
            id: '100g',
            label: '100 g',
            unit: 'g',
            amount: 100,
            gramWeight: 100,
          },
        ],
      });
      createdId = created.id;
      expect(created.visibility).toBe('PRIVATE');
      expect(created.provider).toBe('CUSTOM');
      expect(created.qualityLabel).toBe('PERSONAL');
      expect(created.barcode).toBe('4006381333931');
      expect(created.revision).toBe(1);

      // Duplicate barcode rejected
      await expect(
        custom.createUserFood({
          name: 'Other Granola',
          barcode: '4006381333931',
          nutrients: { energy_kcal: { value: 300, unit: 'kcal' } },
        }),
      ).rejects.toMatchObject({ code: 'DUPLICATE_BARCODE' });

      // Invalid barcode rejected
      await expect(
        custom.createUserFood({
          name: 'Bad Code',
          barcode: '4006381333939',
          nutrients: { energy_kcal: { value: 300, unit: 'kcal' } },
        }),
      ).rejects.toMatchObject({ code: 'INVALID_BARCODE' });

      const updated = await custom.updateUserFood(created.id, {
        name: 'Granola Maison Proteine',
        nutrients: {
          ...created.nutrients,
          protein: { value: 18, unit: 'g' },
        },
      });
      expect(updated.revision).toBe(2);
      expect(updated.nutrients.protein?.value).toBe(18);

      // Outbox sync_queue has both create and update
      const queue = await s1.db.all<{ entity_type: string; entity_id: string }>(
        'SELECT entity_type, entity_id FROM sync_queue WHERE entity_type = ?',
        ['user_foods'],
      );
      expect(queue).toHaveLength(2);
      s1.close();

      // Reopen DB from disk with same ownerId
      const s2 = await setup(dbPath, ownerId);
      try {
        const custom2 = new CustomFoodService(s2.repo);
        const foundByBarcode =
          await custom2.findUserFoodByBarcode('4006381333931');
        expect(foundByBarcode?.id).toBe(createdId);
        expect(foundByBarcode?.name).toBe('Granola Maison Proteine');

        const searched = await custom2.searchUserFoods('granola');
        expect(searched).toHaveLength(1);

        // Archive hides from default listing and search
        await custom2.archiveUserFood(createdId, true);
        expect(await custom2.listUserFoods()).toHaveLength(0);
        expect(
          await custom2.listUserFoods({ includeArchived: true }),
        ).toHaveLength(1);

        // Soft delete tombstones record
        const deleted = await custom2.deleteUserFood(createdId);
        expect(deleted.deletedAt).not.toBeNull();
        await expect(custom2.getUserFood(createdId)).rejects.toMatchObject({
          code: 'FOOD_NOT_FOUND',
        });
      } finally {
        s2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('SQLite food_cache persistence, TTL, and offline stale fallback (§50)', () => {
  it('upserts, searches, respects TTL, keeps stale rows usable offline, and never touches sync_queue', async () => {
    const s = await setup();
    try {
      const cache = new FoodCacheService(s.db, () => s.clock.value);
      const item = canonicalFoodInput({
        id: 'off:3017620422003',
        externalId: '3017620422003',
        provider: 'OPEN_FOOD_FACTS',
        barcode: '3017620422003',
        name: 'Pate a tartiner noisettes',
        brand: 'ChocoBrand',
        qualityLabel: 'COMMUNITY',
        qualityScore: 68,
      });

      await cache.upsertFoodCache(item, { ttlMs: 3600_000 });
      expect(await s.db.all('SELECT * FROM sync_queue')).toHaveLength(0);

      const fresh = await cache.getCachedFood(
        'OPEN_FOOD_FACTS',
        '3017620422003',
      );
      expect(fresh?.isStale).toBe(false);
      expect(fresh?.food.name).toBe('Pate a tartiner noisettes');

      const byCode = await findCachedByBarcode(s.db, '3017620422003', {
        now: s.clock.value,
      });
      expect(byCode?.isStale).toBe(false);

      const searchFresh = await searchFoodCache(s.db, 'noisettes', 10, {
        now: s.clock.value,
      });
      expect(searchFresh).toHaveLength(1);

      // Advance clock past TTL (2 hours later)
      s.clock.value = '2026-09-05T14:00:00.000Z';

      // Online strict lookup ignores expired entry
      expect(
        await getCachedFood(s.db, 'OPEN_FOOD_FACTS', '3017620422003', {
          now: s.clock.value,
          allowStale: false,
        }),
      ).toBeNull();

      // Offline stale fallback returns entry flagged isStale: true
      const stale = await getCachedFood(
        s.db,
        'OPEN_FOOD_FACTS',
        '3017620422003',
        {
          now: s.clock.value,
          allowStale: true,
        },
      );
      expect(stale?.isStale).toBe(true);
      expect(stale?.food.barcode).toBe('3017620422003');

      const stats = await getCacheStats(s.db, s.clock.value);
      expect(stats.totalCount).toBe(1);
      expect(stats.freshCount).toBe(0);
      expect(stats.staleCount).toBe(1);
      expect(stats.byProvider.OPEN_FOOD_FACTS).toBe(1);

      const purged = await purgeExpiredCache(s.db, s.clock.value);
      expect(purged).toBe(1);
      expect((await getCacheStats(s.db, s.clock.value)).totalCount).toBe(0);
    } finally {
      s.close();
    }
  });
});

describe('Open Food Facts & USDA remote providers (§48–§49)', () => {
  it('Open Food Facts maps v2 API payloads with User-Agent and handles 429/offline/unavailable cleanly', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers['User-Agent']).toBe(DEFAULT_OFF_USER_AGENT);
      if (url.includes('/api/v2/product/4006381333931.json')) {
        return jsonResponse({
          status: 1,
          product: {
            code: '4006381333931',
            product_name: 'Avoine Bio',
            brands: 'BioCoop, Other',
            serving_size: '40 g',
            serving_quantity: 40,
            nutriments: {
              'energy-kcal_100g': 370,
              proteins_100g: 13.5,
              carbohydrates_100g: 59,
              fat_100g: 7,
              fiber_100g: 10,
              sodium_100g: 0.005, // 5 mg
            },
          },
        });
      }
      return jsonResponse({ products: [] });
    });

    const off = new OpenFoodFactsProvider({
      fetchFn: fetchMock,
      now: () => '2026-09-05T12:00:00.000Z',
    });

    const found = await off.lookupBarcode('4006381333931');
    expect(found.status).toBe('OK');
    expect(found.data?.provider).toBe('OPEN_FOOD_FACTS');
    expect(found.data?.qualityLabel).toBe('COMMUNITY');
    expect(found.data?.brand).toBe('BioCoop');
    expect(found.data?.nutrients.sodium?.value).toBeCloseTo(5, 6);
    expect(found.data?.nutrients.vitamin_d).toBeUndefined();
    expect(found.data?.servings[0]?.gramWeight).toBe(40);

    // Rate limited (429)
    const offRateLimited = new OpenFoodFactsProvider({
      fetchFn: async () => new Response('Too many requests', { status: 429 }),
    });
    expect((await offRateLimited.search('avoine')).status).toBe('RATE_LIMITED');

    // Offline never invokes fetchFn
    const offlineFetch = vi.fn();
    const offOffline = new OpenFoodFactsProvider({
      fetchFn: offlineFetch,
      isOnline: () => false,
    });
    const offlineRes = await offOffline.lookupBarcode('4006381333931');
    expect(offlineRes.status).toBe('OFFLINE');
    expect(offlineFetch).not.toHaveBeenCalled();

    // Unavailable on network failure
    const offBroken = new OpenFoodFactsProvider({
      fetchFn: async () => {
        throw new Error('ECONNRESET');
      },
    });
    expect((await offBroken.search('milk')).status).toBe('UNAVAILABLE');

    // Missing product name returns null safely
    expect(mapOpenFoodFactsProduct({ code: '12345678' })).toBeNull();
  });

  it('USDA returns CONFIG_REQUIRED without API key and maps Foundation vs Branded foods accurately', async () => {
    const fetchSpy = vi.fn();
    const unconfigured = new UsdaFoodProvider({ fetchFn: fetchSpy });
    const configRes = await unconfigured.search('chicken');
    expect(configRes.status).toBe('CONFIG_REQUIRED');
    expect(configRes.data).toEqual([]);
    expect((await unconfigured.lookupBarcode('036000291452')).status).toBe(
      'CONFIG_REQUIRED',
    );
    expect((await unconfigured.getById('171077')).status).toBe(
      'CONFIG_REQUIRED',
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    const usdaFetch = vi.fn(async (url: string) => {
      expect(url).toContain('api_key=TEST_KEY');
      if (url.includes('/foods/search') && url.includes('dataType=Branded')) {
        return jsonResponse({
          foods: [
            {
              fdcId: 200001,
              description: 'Organic Almond Milk',
              dataType: 'Branded',
              brandName: 'PlantCo',
              gtinUpc: '036000291452',
              servingSize: 240,
              servingSizeUnit: 'ml',
              foodNutrients: [
                { nutrientId: 1008, unitName: 'KCAL', value: 15 },
                { nutrientId: 1003, unitName: 'G', value: 0.6 },
                { nutrientId: 1005, unitName: 'G', value: 0.3 },
                { nutrientId: 1004, unitName: 'G', value: 1.2 },
                { nutrientId: 1087, unitName: 'MG', value: 180 },
              ],
            },
          ],
        });
      }
      return jsonResponse({
        foods: [
          {
            fdcId: 171077,
            description: 'Chicken, broilers or fryers, breast, meat only, raw',
            dataType: 'SR Legacy',
            foodNutrients: [
              { nutrientNumber: '208', unitName: 'KCAL', value: 120 },
              { nutrientNumber: '203', unitName: 'G', value: 22.5 },
              { nutrientNumber: '205', unitName: 'G', value: 0 },
              { nutrientNumber: '204', unitName: 'G', value: 2.6 },
              { nutrientNumber: '307', unitName: 'MG', value: 45 },
              { nutrientNumber: '418', unitName: 'UG', value: 0.21 },
            ],
          },
        ],
      });
    });

    const usda = new UsdaFoodProvider({
      apiKey: 'TEST_KEY',
      fetchFn: usdaFetch,
      now: () => '2026-09-05T12:00:00.000Z',
    });

    const srSearch = await usda.search('chicken breast');
    expect(srSearch.status).toBe('OK');
    expect(srSearch.data[0]?.qualityLabel).toBe('VERIFIED');
    expect(srSearch.data[0]?.verifiedSource).toBe(true);
    expect(srSearch.data[0]?.nutrients.vitamin_b12).toEqual({
      value: 0.21,
      unit: 'µg',
    });

    const brandedLookup = await usda.lookupBarcode('036000291452');
    expect(brandedLookup.status).toBe('OK');
    expect(brandedLookup.data?.qualityLabel).toBe('TRUSTED');
    expect(brandedLookup.data?.baseUnit).toBe('ml');
    expect(brandedLookup.data?.servings[0]?.mlVolume).toBe(240);

    // Rate limited
    const usda429 = new UsdaFoodProvider({
      apiKey: 'TEST_KEY',
      fetchFn: async () => new Response('limit', { status: 429 }),
    });
    expect((await usda429.search('oats')).status).toBe('RATE_LIMITED');

    // Offline
    const usdaOffline = new UsdaFoodProvider({
      apiKey: 'TEST_KEY',
      isOnline: () => false,
    });
    expect((await usdaOffline.search('oats')).status).toBe('OFFLINE');

    expect(mapUsdaFood({ description: 'Missing ID' })).toBeNull();
  });
});

describe('unified search ranking, barcode validation/lookup, and food reports (§51, §57, §60)', () => {
  it('validates and normalizes EAN-8, EAN-13, UPC-A, and UPC-E barcodes with checksum verification', () => {
    expect(normalizeBarcode(' 4006-3813-3393-1 ')).toBe('4006381333931');
    expect(detectBarcodeFormat('4006381333931')).toBe('EAN_13');

    expect(normalizeBarcode('036000291452')).toBe('036000291452');
    expect(detectBarcodeFormat('036000291452')).toBe('UPC_A');

    expect(normalizeBarcode('96385074')).toBe('96385074');
    expect(detectBarcodeFormat('96385074')).toBe('EAN_8');

    expect(normalizeBarcode('04252614')).toBe('04252614');
    expect(detectBarcodeFormat('04252614')).toBe('UPC_E');

    expect(normalizeFoodSearchText('Crème Brûlée — Bio!')).toBe(
      'creme brulee bio',
    );

    for (const bad of ['123', '4006381333930', 'abc4006381333', '96385070']) {
      try {
        normalizeBarcode(bad);
        expect.unreachable(`expected INVALID_BARCODE for ${bad}`);
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe('INVALID_BARCODE');
      }
    }
  });

  it('ranks exact > prefix > alias/brand, boosts favorites & recents, deduplicates, and paginates', async () => {
    const s = await setup();
    try {
      // Isolate the three records under test from new catalog variants, e.g. banana desserts.
      const internalProvider = new InternalFoodProvider();
      vi.spyOn(internalProvider, 'search').mockResolvedValue({
        provider: 'INTERNAL',
        status: 'OK',
        data: INTERNAL_FOOD_CATALOG.filter(
          (food) => food.externalId === 'banana',
        ),
      });
      const custom = new CustomFoodService(s.repo);
      const customBanana = await custom.createUserFood({
        name: 'Banane',
        nutrients: {
          energy_kcal: { value: 90, unit: 'kcal' },
          protein: { value: 1, unit: 'g' },
          carbohydrates: { value: 23, unit: 'g' },
          fat: { value: 0.3, unit: 'g' },
        },
      });

      const remoteProduct = canonicalFoodInput({
        id: 'off:3017620422003',
        externalId: '3017620422003',
        provider: 'OPEN_FOOD_FACTS',
        barcode: '3017620422003',
        name: 'Banane sechee',
        brand: 'SunFruit',
        qualityLabel: 'COMMUNITY',
        qualityScore: 65,
      });
      // Pre-seed cache with same remote product to verify deduplication
      await upsertFoodCache(s.db, remoteProduct, { now: s.clock.value });

      const mockRemote = {
        id: 'OPEN_FOOD_FACTS' as const,
        supportsBarcode: true,
        search: async () => ({
          provider: 'OPEN_FOOD_FACTS' as const,
          status: 'OK' as const,
          data: [remoteProduct],
        }),
        lookupBarcode: async () => ({
          provider: 'OPEN_FOOD_FACTS' as const,
          status: 'OK' as const,
          data: null,
        }),
        getById: async () => ({
          provider: 'OPEN_FOOD_FACTS' as const,
          status: 'OK' as const,
          data: null,
        }),
      };

      const res = await searchFoods({
        query: 'banane',
        internalProvider,
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [mockRemote],
        now: () => s.clock.value,
        favoriteKeys: [
          getFoodKey({ ...customBanana, externalId: customBanana.id }),
        ],
        limit: 2,
        offset: 0,
      });

      // Exact + favorite + custom wins #1; deduplicated so remoteProduct appears only once
      expect(res.items[0]?.food.provider).toBe('CUSTOM');
      expect(res.items[0]?.food.name).toBe('Banane');
      expect(res.total).toBe(3); // custom Banane, internal Banane, deduped Banane sechee
      expect(res.hasMore).toBe(true);

      const page2 = await searchFoods({
        query: 'banane',
        internalProvider,
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [mockRemote],
        now: () => s.clock.value,
        limit: 2,
        offset: 2,
      });
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0]?.food.externalId).toBe('3017620422003');
      expect(page2.items[0]?.fromCache).toBe(false); // live remote preferred over cache
      expect(page2.hasMore).toBe(false);

      // Offline search degrades gracefully and surfaces provider OFFLINE status
      const offlineRes = await searchFoods({
        query: 'banane',
        internalProvider,
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [mockRemote],
        isOnline: () => false,
        now: () => s.clock.value,
      });
      expect(offlineRes.offline).toBe(true);
      expect(offlineRes.providerStatuses.OPEN_FOOD_FACTS).toBe('OFFLINE');
      expect(
        offlineRes.items.some((i) => i.food.externalId === '3017620422003'),
      ).toBe(true);
    } finally {
      s.close();
    }
  });

  it('executes Custom → Cache → Remote barcode lookup with caching and offline stale fallback', async () => {
    const s = await setup();
    try {
      const custom = new CustomFoodService(s.repo);
      const remoteFetch = vi.fn(async () =>
        jsonResponse({
          status: 1,
          product: {
            code: '4006381333931',
            product_name: 'Muesli Proteine',
            brands: 'FitMills',
            nutriments: {
              'energy-kcal_100g': 380,
              proteins_100g: 22,
              carbohydrates_100g: 52,
              fat_100g: 8,
            },
          },
        }),
      );
      const off = new OpenFoodFactsProvider({
        fetchFn: remoteFetch,
        now: () => s.clock.value,
      });
      const usdaMissingKey = new UsdaFoodProvider();

      // 1. Remote hit gets cached
      const hit1 = await lookupBarcode('4006381333931', {
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [usdaMissingKey, off],
        now: () => s.clock.value,
        cacheTtlMs: 3600_000,
      });
      expect(hit1.notFound).toBe(false);
      expect(hit1.source).toBe('OPEN_FOOD_FACTS');
      expect(hit1.stale).toBe(false);
      expect(hit1.providerStatuses.USDA).toBe('CONFIG_REQUIRED');
      expect(hit1.providerStatuses.OPEN_FOOD_FACTS).toBe('OK');
      expect(remoteFetch).toHaveBeenCalledTimes(1);

      // 2. Second lookup hits fresh cache without calling remote
      const hit2 = await lookupBarcode('4006381333931', {
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [off],
        now: () => s.clock.value,
      });
      expect(hit2.source).toBe('CACHE');
      expect(hit2.stale).toBe(false);
      expect(remoteFetch).toHaveBeenCalledTimes(1);

      // 3. Expire cache & go offline -> stale cache fallback still works
      s.clock.value = '2026-09-05T15:00:00.000Z';
      const staleHit = await lookupBarcode('4006381333931', {
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [off],
        isOnline: () => false,
        now: () => s.clock.value,
      });
      expect(staleHit.source).toBe('CACHE');
      expect(staleHit.stale).toBe(true);
      expect(staleHit.providerStatuses.OPEN_FOOD_FACTS).toBe('OFFLINE');

      // 4. Custom food takes precedence over cache/remote
      await custom.createUserFood({
        name: 'Mon Muesli Perso',
        barcode: '4006381333931',
        nutrients: { energy_kcal: { value: 390, unit: 'kcal' } },
      });
      const customHit = await lookupBarcode('4006381333931', {
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [off],
        now: () => s.clock.value,
      });
      expect(customHit.source).toBe('CUSTOM');
      expect(customHit.food?.name).toBe('Mon Muesli Perso');

      // 5. Unknown barcode returns notFound: true
      const missing = await lookupBarcode('96385074', {
        customFoods: custom,
        cacheDb: s.db,
        remoteProviders: [],
        now: () => s.clock.value,
      });
      expect(missing.notFound).toBe(true);
      expect(missing.food).toBeNull();
    } finally {
      s.close();
    }
  });

  it('persists food correction reports (§60) and enforces owner isolation', async () => {
    const s = await setup();
    try {
      const catalog = new FoodCatalogService({ repo: s.repo });
      const suggested: Nutrients = {
        energy_kcal: { value: 365, unit: 'kcal' },
        protein: { value: 14, unit: 'g' },
      };

      const report = await catalog.submitFoodReport({
        provider: 'OPEN_FOOD_FACTS',
        externalId: '4006381333931',
        barcode: '4006-3813-3393-1',
        foodName: 'Avoine Bio',
        reason: 'INCORRECT_CALORIES',
        suggestedNutrients: suggested,
        comment: 'Label says 365 kcal per 100g',
      });
      expect(report.status).toBe('PENDING');
      expect(report.barcode).toBe('4006381333931');
      expect(report.suggestedNutrients?.energy_kcal?.value).toBe(365);

      const reports = await listFoodReports(s.repo, s.ownerId);
      expect(reports).toHaveLength(1);
      expect(reports[0]?.id).toBe(report.id);

      const queueRows = await s.db.all<{ entity_type: string }>(
        'SELECT entity_type FROM sync_queue WHERE entity_type = ?',
        ['food_reports'],
      );
      expect(queueRows).toHaveLength(1);

      // Wrong owner rejected
      await expect(
        submitFoodReport(s.repo, '99999999-9999-4999-8999-999999999999', {
          provider: 'OPEN_FOOD_FACTS',
          externalId: '1',
          foodName: 'Test',
          reason: 'OTHER',
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });

      await expect(
        listFoodReports(s.repo, '99999999-9999-4999-8999-999999999999'),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    } finally {
      s.close();
    }
  });

  it('applies recency and favorite boosts case-insensitively for custom:<uuid> and open_food_facts:<code> keys', async () => {
    const s = await setup();
    try {
      const custom = new CustomFoodService(s.repo);
      const customGranola = await custom.createUserFood({
        name: 'Granola Proteine',
        nutrients: {
          energy_kcal: { value: 420, unit: 'kcal' },
          protein: { value: 18, unit: 'g' },
          carbohydrates: { value: 52, unit: 'g' },
          fat: { value: 14, unit: 'g' },
        },
      });

      const offGranola = canonicalFoodInput({
        id: 'off:3017620422003',
        externalId: '3017620422003',
        provider: 'OPEN_FOOD_FACTS',
        barcode: '3017620422003',
        name: 'Granola Proteine',
        brand: 'BioFarm',
        qualityLabel: 'COMMUNITY',
        qualityScore: 68,
      });
      await upsertFoodCache(s.db, offGranola, { now: s.clock.value });

      const baseline = await searchFoods({
        query: 'granola proteine',
        customFoods: custom,
        cacheDb: s.db,
        now: () => s.clock.value,
      });
      const baseCustomScore = baseline.items.find(
        (i) => i.food.provider === 'CUSTOM',
      )?.score;
      const baseOffScore = baseline.items.find(
        (i) => i.food.provider === 'OPEN_FOOD_FACTS',
      )?.score;
      expect(baseCustomScore).toBeDefined();
      expect(baseOffScore).toBeDefined();

      // Pass lowercase keys matching diaryOperations.ts format (`custom:<uuid>`, `open_food_facts:<code>`)
      const boosted = await searchFoods({
        query: 'granola proteine',
        customFoods: custom,
        cacheDb: s.db,
        now: () => s.clock.value,
        recentKeys: [
          `custom:${customGranola.id}`,
          `open_food_facts:${offGranola.externalId}`,
        ],
      });
      const boostedCustomScore = boosted.items.find(
        (i) => i.food.provider === 'CUSTOM',
      )?.score;
      const boostedOffScore = boosted.items.find(
        (i) => i.food.provider === 'OPEN_FOOD_FACTS',
      )?.score;

      expect(boostedCustomScore).toBe(baseCustomScore! + 150);
      expect(boostedOffScore).toBe(baseOffScore! + 150);
    } finally {
      s.close();
    }
  });

  it('P1-13: tolerates 1-2 char French typos, parses quantity+unit prefixes, ranks Oeuf entier #1, filters OFF-FR calorie anomalies, adds household portions, and fixes FR accents', async () => {
    const s = await setup();
    try {
      // 1. Typo tolerance: jamon blanc, yagourt, frommage blanc
      const typoHam = await searchFoods({
        query: 'jamon blanc',
        country: 'fr',
        includeRemote: false,
      });
      expect(
        typoHam.items.some((i) => i.food.name === 'Jambon blanc dégraissé'),
      ).toBe(true);

      const typoYogurt = await searchFoods({
        query: 'yagourt',
        country: 'fr',
        includeRemote: false,
      });
      expect(
        typoYogurt.items.some((i) =>
          i.food.name.toLowerCase().includes('yaourt'),
        ),
      ).toBe(true);

      const typoFromage = await searchFoods({
        query: 'frommage blanc',
        country: 'fr',
        includeRemote: false,
      });
      expect(
        typoFromage.items.some((i) =>
          i.food.name.toLowerCase().includes('fromage blanc'),
        ),
      ).toBe(true);

      // 2. Prefix quantity + unit parsing: "1 yaourt", "1 pot skyr", "2 tranches pain complet", "1 cuillère à soupe"
      const oneYogurt = await searchFoods({
        query: '1 yaourt',
        country: 'fr',
        includeRemote: false,
      });
      expect(oneYogurt.items[0]?.food.name.toLowerCase()).toContain('yaourt');

      const onePotSkyr = await searchFoods({
        query: '1 pot skyr',
        country: 'fr',
        includeRemote: false,
      });
      expect(onePotSkyr.items[0]?.food.externalId).toBe('skyr-plain');

      const twoSlicesBread = await searchFoods({
        query: '2 tranches pain complet',
        country: 'fr',
        includeRemote: false,
      });
      expect(twoSlicesBread.items[0]?.food.externalId).toBe(
        'whole-wheat-bread',
      );

      const oneTbsp = await searchFoods({
        query: '1 cuillère à soupe',
        country: 'fr',
        includeRemote: false,
      });
      expect(oneTbsp.items.length).toBeGreaterThan(0);
      expect(
        oneTbsp.items.some((i) =>
          i.food.servings.some((srv) => srv.unit === 'tbsp'),
        ),
      ).toBe(true);

      // 3. Singular "oeuf" ranks Oeuf entier (50 g) ahead of Oeuf (Intermarché) 100g
      const eggSearch = await searchFoods({
        query: 'oeuf',
        country: 'fr',
        includeRemote: false,
      });
      expect(eggSearch.items[0]?.food.externalId).toBe('whole-egg');
      expect(eggSearch.items[0]?.food.servings[0]?.gramWeight).toBe(50);

      // 4. OFF-FR absurd calorie anomaly filtered (fresh "Pomme" > 120 kcal/100g excluded)
      const appleSearch = await searchFoods({
        query: 'pomme',
        country: 'fr',
        includeRemote: false,
        limit: 15,
      });
      expect(
        appleSearch.items.some(
          (i) =>
            i.food.name.toLowerCase() === 'pomme' &&
            (i.food.nutrients.energy_kcal?.value ?? 0) > 120,
        ),
      ).toBe(false);

      // 5. OFF-FR household portions injected (skyr 150 g, yaourt 125 g, verre 250 ml)
      const skyrOff = await searchFoods({
        query: 'skyr danone',
        country: 'fr',
        includeRemote: false,
      });
      const danoneSkyr = skyrOff.items.find(
        (i) =>
          i.food.provider === 'OPEN_FOOD_FACTS' && i.food.brand === 'Danone',
      )?.food;
      expect(danoneSkyr).toBeDefined();
      expect(danoneSkyr!.servings.some((srv) => srv.gramWeight === 150)).toBe(
        true,
      );

      // 6. French accents corrected in starter/extended catalog
      const internalNames = INTERNAL_FOOD_CATALOG.map((f) => f.name);
      expect(internalNames).toContain('Jambon blanc dégraissé');
      expect(internalNames).toContain('Steak haché 5% MG cuit');
      expect(internalNames).toContain('Pâtes complètes cuites');
    } finally {
      s.close();
    }
  });
});
