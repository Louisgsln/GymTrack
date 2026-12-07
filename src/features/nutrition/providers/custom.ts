import { z } from 'zod';
import type { EntityRepository } from '../../../repositories/entities';
import {
  canonicalFoodItemSchema,
  foodBaseUnitSchema,
  foodServingOptionSchema,
  foodVisibilitySchema,
  nutrientsSchema,
  userFoodSchema,
  type CanonicalFoodItem,
  type FoodBaseUnit,
  type FoodServingOption,
  type FoodVisibility,
  type Nutrients,
  type UserFood,
} from '../../../types/nutrition';
import { DomainError } from '../../../utils/errors';
import { computeFoodQuality } from '../quality';
import {
  normalizeBarcode,
  normalizeFoodSearchText,
  type FoodProvider,
  type ProviderLookupOptions,
  type ProviderResult,
  type ProviderSearchOptions,
} from './types';

const createUserFoodInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  aliases: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  brand: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  barcode: z.string().trim().min(1).max(40).optional(),
  country: z.string().trim().min(2).max(10).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  baseQuantity: z.number().finite().positive().default(100),
  baseUnit: foodBaseUnitSchema.default('g'),
  nutrients: nutrientsSchema,
  servings: z.array(foodServingOptionSchema).min(1).max(30).optional(),
  allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  dietaryTags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  visibility: foodVisibilitySchema.optional(),
});

export type CreateUserFoodInput = z.input<typeof createUserFoodInputSchema>;

const updateUserFoodInputSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  aliases: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  brand: z.string().trim().min(1).max(120).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  category: z.string().trim().min(1).max(100).nullable().optional(),
  barcode: z.string().trim().min(1).max(40).nullable().optional(),
  country: z.string().trim().min(2).max(10).nullable().optional(),
  language: z.string().trim().min(2).max(10).nullable().optional(),
  baseQuantity: z.number().finite().positive().optional(),
  baseUnit: foodBaseUnitSchema.optional(),
  nutrients: nutrientsSchema.optional(),
  servings: z.array(foodServingOptionSchema).min(1).max(30).optional(),
  allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  dietaryTags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  visibility: foodVisibilitySchema.optional(),
  archived: z.boolean().optional(),
});

export type UpdateUserFoodInput = z.input<typeof updateUserFoodInputSchema>;

function defaultServingsForBase(
  baseQuantity: number,
  baseUnit: FoodBaseUnit,
): FoodServingOption[] {
  if (baseUnit === 'ml') {
    return [
      {
        id: 'serving-base',
        label: `${baseQuantity} ml`,
        unit: 'ml',
        amount: baseQuantity,
        mlVolume: baseQuantity,
        isDefault: true,
      },
    ];
  }
  if (baseUnit === 'serving') {
    return [
      {
        id: 'serving-base',
        label: `${baseQuantity} serving`,
        unit: 'serving',
        amount: baseQuantity,
        isDefault: true,
      },
    ];
  }
  return [
    {
      id: 'serving-base',
      label: `${baseQuantity} g`,
      unit: 'g',
      amount: baseQuantity,
      gramWeight: baseQuantity,
      isDefault: true,
    },
  ];
}

function assertValidNutrients(nutrients: unknown): Nutrients {
  const parsed = nutrientsSchema.safeParse(nutrients);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    throw new DomainError('INVALID_NUTRIENT');
  }
  return parsed.data;
}

function assertValidServings(
  servings: unknown,
  baseQuantity: number,
  baseUnit: FoodBaseUnit,
): FoodServingOption[] {
  if (servings === undefined) {
    return defaultServingsForBase(baseQuantity, baseUnit);
  }
  const parsed = z
    .array(foodServingOptionSchema)
    .min(1)
    .max(30)
    .safeParse(servings);
  if (!parsed.success) {
    throw new DomainError('INVALID_SERVING');
  }
  const ids = new Set<string>();
  for (const option of parsed.data) {
    if (ids.has(option.id)) throw new DomainError('INVALID_SERVING');
    ids.add(option.id);
  }
  return parsed.data;
}

export function userFoodToCanonical(food: UserFood): CanonicalFoodItem {
  return canonicalFoodItemSchema.parse({
    id: food.id,
    externalId: food.externalId ?? food.id,
    provider: 'CUSTOM',
    barcode: food.barcode,
    name: food.name,
    aliases: food.aliases,
    brand: food.brand,
    description: food.description,
    category: food.category,
    country: food.country,
    language: food.language,
    baseQuantity: food.baseQuantity,
    baseUnit: food.baseUnit,
    nutrients: food.nutrients,
    servings: food.servings,
    qualityScore: food.qualityScore,
    qualityLabel: 'PERSONAL',
    verifiedSource: false,
    allergens: food.allergens,
    dietaryTags: food.dietaryTags,
    deletedAt: food.deletedAt ?? null,
    createdAt: food.createdAt,
    updatedAt: food.updatedAt,
  });
}

export class CustomFoodService implements FoodProvider {
  readonly id = 'CUSTOM' as const;
  readonly supportsBarcode = true;

  constructor(private readonly repo: EntityRepository) {}

  async createUserFood(input: CreateUserFoodInput): Promise<UserFood> {
    assertValidNutrients(input.nutrients);
    const baseQuantity = input.baseQuantity ?? 100;
    const baseUnit = input.baseUnit ?? 'g';
    const servings = assertValidServings(
      input.servings,
      baseQuantity,
      baseUnit,
    );
    const parsed = createUserFoodInputSchema.parse({
      ...input,
      baseQuantity,
      baseUnit,
      servings,
    });
    const normalizedCode = parsed.barcode
      ? normalizeBarcode(parsed.barcode)
      : undefined;

    const quality = computeFoodQuality({
      provider: 'CUSTOM',
      baseQuantity: parsed.baseQuantity,
      baseUnit: parsed.baseUnit,
      nutrients: parsed.nutrients,
      servings,
      brand: parsed.brand,
      category: parsed.category,
      barcode: normalizedCode,
    });

    const visibility: FoodVisibility = parsed.visibility ?? 'PRIVATE';

    return this.repo.db.transaction(async (tx) => {
      if (normalizedCode) {
        const existing = (await this.repo.list('user_foods', tx)).find(
          (item) => !item.deletedAt && item.barcode === normalizedCode,
        );
        if (existing) {
          throw new DomainError('DUPLICATE_BARCODE');
        }
      }

      const base = this.repo.base();
      const entity = userFoodSchema.parse({
        ...base,
        externalId: base.id,
        provider: 'CUSTOM',
        name: parsed.name,
        aliases: parsed.aliases,
        brand: parsed.brand,
        description: parsed.description,
        category: parsed.category,
        barcode: normalizedCode,
        country: parsed.country,
        language: parsed.language,
        baseQuantity: parsed.baseQuantity,
        baseUnit: parsed.baseUnit,
        nutrients: parsed.nutrients,
        servings,
        qualityScore: quality.score,
        qualityLabel: quality.label,
        verifiedSource: false,
        allergens: parsed.allergens,
        dietaryTags: parsed.dietaryTags,
        visibility,
        archived: false,
        deletedAt: null,
      });

      return this.repo.save('user_foods', entity, tx);
    });
  }

  async updateUserFood(
    id: string,
    patch: UpdateUserFoodInput,
  ): Promise<UserFood> {
    if (patch.nutrients !== undefined) {
      assertValidNutrients(patch.nutrients);
    }
    const parsed = updateUserFoodInputSchema.parse(patch);
    const normalizedCode =
      parsed.barcode === undefined
        ? undefined
        : parsed.barcode === null
          ? null
          : normalizeBarcode(parsed.barcode);

    return this.repo.db.transaction(async (tx) => {
      let current: UserFood;
      try {
        current = await this.repo.get('user_foods', id, tx);
      } catch (err) {
        if (err instanceof DomainError && err.code === 'NOT_FOUND') {
          throw new DomainError('FOOD_NOT_FOUND');
        }
        throw err;
      }
      if (current.deletedAt) {
        throw new DomainError('FOOD_NOT_FOUND');
      }

      const nextBaseQuantity = parsed.baseQuantity ?? current.baseQuantity;
      const nextBaseUnit = parsed.baseUnit ?? current.baseUnit;
      const nextServings =
        parsed.servings !== undefined
          ? assertValidServings(parsed.servings, nextBaseQuantity, nextBaseUnit)
          : current.servings;
      const nextNutrients = parsed.nutrients ?? current.nutrients;
      const nextBarcode =
        normalizedCode === undefined
          ? current.barcode
          : normalizedCode === null
            ? undefined
            : normalizedCode;

      if (nextBarcode && nextBarcode !== current.barcode) {
        const collision = (await this.repo.list('user_foods', tx)).find(
          (item) =>
            item.id !== id && !item.deletedAt && item.barcode === nextBarcode,
        );
        if (collision) {
          throw new DomainError('DUPLICATE_BARCODE');
        }
      }

      const nextBrand =
        parsed.brand === undefined
          ? current.brand
          : parsed.brand === null
            ? undefined
            : parsed.brand;
      const nextCategory =
        parsed.category === undefined
          ? current.category
          : parsed.category === null
            ? undefined
            : parsed.category;
      const nextDescription =
        parsed.description === undefined
          ? current.description
          : parsed.description === null
            ? undefined
            : parsed.description;
      const nextCountry =
        parsed.country === undefined
          ? current.country
          : parsed.country === null
            ? undefined
            : parsed.country;
      const nextLanguage =
        parsed.language === undefined
          ? current.language
          : parsed.language === null
            ? undefined
            : parsed.language;

      const quality = computeFoodQuality({
        provider: 'CUSTOM',
        baseQuantity: nextBaseQuantity,
        baseUnit: nextBaseUnit,
        nutrients: nextNutrients,
        servings: nextServings,
        brand: nextBrand,
        category: nextCategory,
        barcode: nextBarcode,
      });

      const updated = userFoodSchema.parse({
        ...current,
        name: parsed.name ?? current.name,
        aliases: parsed.aliases ?? current.aliases,
        brand: nextBrand,
        description: nextDescription,
        category: nextCategory,
        barcode: nextBarcode,
        country: nextCountry,
        language: nextLanguage,
        baseQuantity: nextBaseQuantity,
        baseUnit: nextBaseUnit,
        nutrients: nextNutrients,
        servings: nextServings,
        allergens: parsed.allergens ?? current.allergens,
        dietaryTags: parsed.dietaryTags ?? current.dietaryTags,
        visibility: parsed.visibility ?? current.visibility ?? 'PRIVATE',
        archived: parsed.archived ?? current.archived ?? false,
        qualityScore: quality.score,
        qualityLabel: quality.label,
      });

      return this.repo.save('user_foods', updated, tx);
    });
  }

  async archiveUserFood(id: string, archived = true): Promise<UserFood> {
    return this.updateUserFood(id, { archived });
  }

  async deleteUserFood(id: string): Promise<UserFood> {
    return this.repo.db.transaction(async (tx) => {
      let current: UserFood;
      try {
        current = await this.repo.get('user_foods', id, tx);
      } catch (err) {
        if (err instanceof DomainError && err.code === 'NOT_FOUND') {
          throw new DomainError('FOOD_NOT_FOUND');
        }
        throw err;
      }
      if (current.deletedAt) return current;
      return this.repo.save(
        'user_foods',
        {
          ...current,
          deletedAt: this.repo.runtime.now(),
        },
        tx,
      );
    });
  }

  async getUserFood(id: string): Promise<UserFood> {
    let food: UserFood;
    try {
      food = await this.repo.get('user_foods', id);
    } catch (err) {
      if (err instanceof DomainError && err.code === 'NOT_FOUND') {
        throw new DomainError('FOOD_NOT_FOUND');
      }
      throw err;
    }
    if (food.deletedAt) {
      throw new DomainError('FOOD_NOT_FOUND');
    }
    return food;
  }

  async listUserFoods(options?: {
    includeArchived?: boolean;
    includeDeleted?: boolean;
  }): Promise<UserFood[]> {
    const all = await this.repo.list('user_foods');
    return all
      .filter(
        (item) =>
          (options?.includeDeleted || !item.deletedAt) &&
          (options?.includeArchived || !item.archived),
      )
      .sort(
        (a, b) =>
          normalizeFoodSearchText(a.name).localeCompare(
            normalizeFoodSearchText(b.name),
          ) || a.id.localeCompare(b.id),
      );
  }

  async searchUserFoods(
    query: string,
    options?: { limit?: number; includeArchived?: boolean },
  ): Promise<UserFood[]> {
    const items = await this.listUserFoods({
      includeArchived: options?.includeArchived,
    });
    const normalizedQuery = normalizeFoodSearchText(query);
    const limit = Math.max(1, options?.limit ?? 25);
    if (!normalizedQuery) {
      return items.slice(0, limit);
    }
    const tokens = normalizedQuery.split(' ').filter(Boolean);
    return items
      .filter((item) => {
        const fields = [
          normalizeFoodSearchText(item.name),
          item.brand ? normalizeFoodSearchText(item.brand) : '',
          ...(item.aliases ?? []).map(normalizeFoodSearchText),
          item.barcode ?? '',
        ].filter(Boolean);
        return tokens.every((token) =>
          fields.some((field) => field.includes(token)),
        );
      })
      .slice(0, limit);
  }

  async findUserFoodByBarcode(barcode: string): Promise<UserFood | null> {
    const normalized = normalizeBarcode(barcode);
    const items = await this.listUserFoods({ includeArchived: true });
    return items.find((item) => item.barcode === normalized) ?? null;
  }

  async search(
    query: string,
    options?: ProviderSearchOptions,
  ): Promise<ProviderResult<CanonicalFoodItem[]>> {
    const limit = Math.max(1, options?.limit ?? 25);
    const offset = Math.max(0, options?.offset ?? 0);
    const matches = await this.searchUserFoods(query, {
      limit: limit + offset,
      includeArchived: false,
    });
    return {
      provider: this.id,
      status: 'OK',
      data: matches.slice(offset, offset + limit).map(userFoodToCanonical),
    };
  }

  async lookupBarcode(
    barcode: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const match = await this.findUserFoodByBarcode(barcode);
    return {
      provider: this.id,
      status: 'OK',
      data: match ? userFoodToCanonical(match) : null,
    };
  }

  async getById(
    externalId: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    try {
      const food = await this.getUserFood(externalId);
      return {
        provider: this.id,
        status: 'OK',
        data: userFoodToCanonical(food),
      };
    } catch (err) {
      if (err instanceof DomainError && err.code === 'FOOD_NOT_FOUND') {
        return { provider: this.id, status: 'OK', data: null };
      }
      throw err;
    }
  }
}
