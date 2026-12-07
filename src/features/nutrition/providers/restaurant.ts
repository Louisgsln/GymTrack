import {
  canonicalFoodItemSchema,
  type CanonicalFoodItem,
  type FoodServingOption,
} from '../../../types/nutrition';
import type { RestaurantDatasetItem } from '../../../types/nutritionAdvanced';
import { computeFoodQuality } from '../quality';
import {
  normalizeFoodSearchText,
  type FoodProvider,
  type ProviderLookupOptions,
  type ProviderResult,
  type ProviderSearchOptions,
} from './types';

export interface RestaurantProviderConfig {
  /** Authorized restaurant nutrition dataset items (zero scraping, zero fabricated menus). */
  dataset?: readonly RestaurantDatasetItem[];
  /** Optional async loader for an authorized licensed restaurant dataset. */
  loadDataset?: () => Promise<readonly RestaurantDatasetItem[]>;
  now?: () => string;
}

function buildRestaurantCanonicalItem(
  item: RestaurantDatasetItem,
  fallbackNow: string,
): CanonicalFoodItem {
  const defaultServing: FoodServingOption = {
    id: 'default',
    label: item.servingDescription,
    unit: 'serving',
    amount: 1,
    ...(item.servingGrams !== undefined
      ? { gramWeight: item.servingGrams }
      : {}),
    isDefault: true,
  };

  const servings: FoodServingOption[] =
    item.servings && item.servings.length > 0
      ? item.servings.map((serving, index) => ({
          ...serving,
          ...(index === 0 && !item.servings!.some((s) => s.isDefault)
            ? { isDefault: true }
            : {}),
        }))
      : [defaultServing];

  const quality = computeFoodQuality({
    provider: 'RESTAURANT',
    verifiedSource: item.verifiedSource,
    brand: item.restaurantName,
    category: item.menuCategory,
    baseQuantity: 1,
    baseUnit: 'serving',
    nutrients: item.nutrients,
    servings,
  });

  const timestamp = item.updatedAt || fallbackNow;

  return canonicalFoodItemSchema.parse({
    id: `restaurant:${item.id}`,
    externalId: item.id,
    provider: 'RESTAURANT',
    name: item.itemName,
    brand: item.restaurantName,
    ...(item.description ? { description: item.description } : {}),
    ...(item.menuCategory ? { category: item.menuCategory } : {}),
    ...(item.country ? { country: item.country } : {}),
    ...(item.language ? { language: item.language } : {}),
    baseQuantity: 1,
    baseUnit: 'serving',
    nutrients: item.nutrients,
    servings,
    qualityScore: quality.score,
    qualityLabel: 'TRUSTED',
    verifiedSource: item.verifiedSource,
    ...(item.allergens ? { allergens: item.allergens } : {}),
    ...(item.dietaryTags ? { dietaryTags: item.dietaryTags } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

function scoreRestaurantItem(
  item: RestaurantDatasetItem,
  normalizedQuery: string,
  tokens: string[],
): number {
  if (!normalizedQuery) return 100;

  const itemName = normalizeFoodSearchText(item.itemName);
  const restaurantName = normalizeFoodSearchText(item.restaurantName);
  const category = item.menuCategory
    ? normalizeFoodSearchText(item.menuCategory)
    : '';
  const description = item.description
    ? normalizeFoodSearchText(item.description)
    : '';
  const tags = (item.dietaryTags ?? []).map(normalizeFoodSearchText).join(' ');

  if (itemName === normalizedQuery) return 1000;
  if (itemName.startsWith(normalizedQuery)) return 850;
  if (restaurantName === normalizedQuery) return 750;
  if (restaurantName.startsWith(normalizedQuery)) return 700;

  const combined = `${itemName} ${restaurantName} ${category} ${description} ${tags}`;
  const combinedWords = combined.split(' ').filter(Boolean);

  if (
    tokens.length > 0 &&
    tokens.every((token) =>
      combinedWords.some((word) => word === token || word.startsWith(token)),
    )
  ) {
    return 600;
  }

  if (combined.includes(normalizedQuery)) return 450;
  if (tokens.length > 0 && tokens.every((token) => combined.includes(token))) {
    return 350;
  }

  return 0;
}

/**
 * Authorized restaurant menu food provider (§75).
 * Strictly zero web scraping and zero fabricated external menus: returns
 * `status: 'CONFIG_REQUIRED'` unless an authorized `RestaurantDatasetItem[]`
 * dataset is injected.
 */
export class RestaurantFoodProvider implements FoodProvider {
  readonly id = 'RESTAURANT' as const;
  readonly supportsBarcode = false;

  private readonly staticDataset?: readonly RestaurantDatasetItem[];
  private readonly loadDataset?: () => Promise<
    readonly RestaurantDatasetItem[]
  >;
  private readonly now: () => string;

  constructor(config: RestaurantProviderConfig = {}) {
    this.staticDataset = config.dataset;
    this.loadDataset = config.loadDataset;
    this.now = config.now ?? (() => new Date().toISOString());
  }

  private async resolveDataset(): Promise<
    readonly RestaurantDatasetItem[] | null
  > {
    if (this.loadDataset) {
      const loaded = await this.loadDataset();
      return loaded.length > 0 ? loaded : null;
    }
    if (this.staticDataset && this.staticDataset.length > 0) {
      return this.staticDataset;
    }
    return null;
  }

  async search(
    query: string,
    options: ProviderSearchOptions = {},
  ): Promise<ProviderResult<CanonicalFoodItem[]>> {
    const dataset = await this.resolveDataset();
    if (!dataset) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: [],
        message: 'Authorized restaurant dataset not configured.',
      };
    }

    const normalizedQuery = normalizeFoodSearchText(query);
    const tokens = normalizedQuery
      ? normalizedQuery.split(' ').filter(Boolean)
      : [];
    const countryFilter = options.country?.trim().toLowerCase();
    const languageFilter = options.language?.trim().toLowerCase();
    const fallbackNow = this.now();

    const scored: {
      item: RestaurantDatasetItem;
      score: number;
    }[] = [];

    for (const item of dataset) {
      if (
        countryFilter &&
        item.country &&
        item.country.trim().toLowerCase() !== countryFilter
      ) {
        continue;
      }
      if (
        languageFilter &&
        item.language &&
        item.language.trim().toLowerCase() !== languageFilter
      ) {
        continue;
      }
      const score = scoreRestaurantItem(item, normalizedQuery, tokens);
      if (score > 0) {
        scored.push({ item, score });
      }
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        a.item.restaurantName.localeCompare(b.item.restaurantName) ||
        a.item.itemName.localeCompare(b.item.itemName) ||
        a.item.id.localeCompare(b.item.id),
    );

    const offset = Math.max(0, options.offset ?? 0);
    const limit = Math.max(1, options.limit ?? 20);
    const page = scored
      .slice(offset, offset + limit)
      .map(({ item }) => buildRestaurantCanonicalItem(item, fallbackNow));

    return {
      provider: this.id,
      status: 'OK',
      data: page,
    };
  }

  async lookupBarcode(
    _barcode: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const dataset = await this.resolveDataset();
    if (!dataset) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: null,
        message: 'Authorized restaurant dataset not configured.',
      };
    }
    return {
      provider: this.id,
      status: 'OK',
      data: null,
      message: 'Restaurant provider does not support retail barcode lookups.',
    };
  }

  async getById(
    externalId: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const dataset = await this.resolveDataset();
    if (!dataset) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: null,
        message: 'Authorized restaurant dataset not configured.',
      };
    }

    const cleanedId = externalId.startsWith('restaurant:')
      ? externalId.slice('restaurant:'.length)
      : externalId;
    const found = dataset.find((item) => item.id === cleanedId);
    if (!found) {
      return {
        provider: this.id,
        status: 'OK',
        data: null,
      };
    }

    return {
      provider: this.id,
      status: 'OK',
      data: buildRestaurantCanonicalItem(found, this.now()),
    };
  }
}
