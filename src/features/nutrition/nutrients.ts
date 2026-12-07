import {
  CANONICAL_NUTRIENT_UNITS,
  foodServingOptionSchema,
  foodSnapshotSchema,
  nutrientsSchema,
  nutrientsToNutrientValues,
  nutrientValuesToNutrients,
  type CanonicalFoodItem,
  type CanonicalNutrientKey,
  type FoodServingOption,
  type FoodSnapshot,
  type NutrientAmount,
  type Nutrients,
  type NutrientUnit,
  type NutrientValues,
} from '../../types/nutrition';
import { DomainError } from '../../utils/errors';

export {
  CANONICAL_NUTRIENT_UNITS,
  nutrientsToNutrientValues,
  nutrientValuesToNutrients,
  type CanonicalNutrientKey,
  type NutrientAmount,
  type Nutrients,
  type NutrientUnit,
  type NutrientValues,
};

export type NutrientCategory =
  'energy' | 'macro' | 'fat_breakdown' | 'mineral' | 'vitamin';

export interface NutrientDefinition {
  readonly key: CanonicalNutrientKey;
  readonly unit: NutrientUnit;
  readonly category: NutrientCategory;
  readonly isCoreMacro?: boolean;
}

export const NUTRIENT_REGISTRY: Readonly<
  Record<CanonicalNutrientKey, NutrientDefinition>
> = {
  energy_kcal: { key: 'energy_kcal', unit: 'kcal', category: 'energy' },
  energy_kj: { key: 'energy_kj', unit: 'kJ', category: 'energy' },
  protein: {
    key: 'protein',
    unit: 'g',
    category: 'macro',
    isCoreMacro: true,
  },
  carbohydrates: {
    key: 'carbohydrates',
    unit: 'g',
    category: 'macro',
    isCoreMacro: true,
  },
  fat: {
    key: 'fat',
    unit: 'g',
    category: 'macro',
    isCoreMacro: true,
  },
  fiber: { key: 'fiber', unit: 'g', category: 'macro' },
  sugars: { key: 'sugars', unit: 'g', category: 'macro' },
  added_sugars: { key: 'added_sugars', unit: 'g', category: 'macro' },
  saturated_fat: {
    key: 'saturated_fat',
    unit: 'g',
    category: 'fat_breakdown',
  },
  monounsaturated_fat: {
    key: 'monounsaturated_fat',
    unit: 'g',
    category: 'fat_breakdown',
  },
  polyunsaturated_fat: {
    key: 'polyunsaturated_fat',
    unit: 'g',
    category: 'fat_breakdown',
  },
  trans_fat: { key: 'trans_fat', unit: 'g', category: 'fat_breakdown' },
  sugar_alcohols: { key: 'sugar_alcohols', unit: 'g', category: 'macro' },
  cholesterol: { key: 'cholesterol', unit: 'mg', category: 'fat_breakdown' },
  sodium: { key: 'sodium', unit: 'mg', category: 'mineral' },
  salt: { key: 'salt', unit: 'g', category: 'mineral' },
  potassium: { key: 'potassium', unit: 'mg', category: 'mineral' },
  calcium: { key: 'calcium', unit: 'mg', category: 'mineral' },
  iron: { key: 'iron', unit: 'mg', category: 'mineral' },
  magnesium: { key: 'magnesium', unit: 'mg', category: 'mineral' },
  zinc: { key: 'zinc', unit: 'mg', category: 'mineral' },
  phosphorus: { key: 'phosphorus', unit: 'mg', category: 'mineral' },
  vitamin_a: { key: 'vitamin_a', unit: 'µg', category: 'vitamin' },
  vitamin_b1: { key: 'vitamin_b1', unit: 'mg', category: 'vitamin' },
  vitamin_b2: { key: 'vitamin_b2', unit: 'mg', category: 'vitamin' },
  vitamin_b3: { key: 'vitamin_b3', unit: 'mg', category: 'vitamin' },
  vitamin_b5: { key: 'vitamin_b5', unit: 'mg', category: 'vitamin' },
  vitamin_b6: { key: 'vitamin_b6', unit: 'mg', category: 'vitamin' },
  vitamin_b7: { key: 'vitamin_b7', unit: 'µg', category: 'vitamin' },
  vitamin_b9: { key: 'vitamin_b9', unit: 'µg', category: 'vitamin' },
  vitamin_b12: { key: 'vitamin_b12', unit: 'µg', category: 'vitamin' },
  vitamin_c: { key: 'vitamin_c', unit: 'mg', category: 'vitamin' },
  vitamin_d: { key: 'vitamin_d', unit: 'µg', category: 'vitamin' },
  vitamin_e: { key: 'vitamin_e', unit: 'mg', category: 'vitamin' },
  vitamin_k: { key: 'vitamin_k', unit: 'µg', category: 'vitamin' },
};

export function getNutrientDefinition(
  key: string,
): NutrientDefinition | undefined {
  return (NUTRIENT_REGISTRY as Record<string, NutrientDefinition | undefined>)[
    key
  ];
}

export function getNutrientsByCategory(
  category: NutrientCategory,
): NutrientDefinition[] {
  return Object.values(NUTRIENT_REGISTRY).filter(
    (def) => def.category === category,
  );
}

/** Exact thermodynamic kcal <-> kJ factor (no premature rounding). */
export const KCAL_TO_KJ_FACTOR = 4.184;

/** Standard EU/codex salt-to-sodium ratio: salt(g) = sodium(g) * 2.5 = sodium(mg) / 400. */
export const SODIUM_MG_PER_SALT_G = 400;

const OZ_TO_GRAMS = 28.349523125;

type MassUnit = 'g' | 'mg' | 'µg';

const MASS_SCALE_EXPONENT: Record<MassUnit, number> = {
  g: 0,
  mg: -3,
  µg: -6,
};

function isMassUnit(unit: NutrientUnit): unit is MassUnit {
  return unit === 'g' || unit === 'mg' || unit === 'µg';
}

function assertNonNegativeFinite(value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new DomainError('INVALID_NUTRIENT');
  }
}

function assertPositiveFiniteServing(value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
}

/** Lossless conversion from kcal to kJ without rounding. */
export function kcalToKj(kcal: number): number {
  assertNonNegativeFinite(kcal);
  return kcal * KCAL_TO_KJ_FACTOR;
}

/** Lossless conversion from kJ to kcal without rounding. */
export function kjToKcal(kj: number): number {
  assertNonNegativeFinite(kj);
  return kj / KCAL_TO_KJ_FACTOR;
}

/** Lossless conversion from sodium (mg) to salt (g) without rounding. */
export function sodiumMgToSaltG(sodiumMg: number): number {
  assertNonNegativeFinite(sodiumMg);
  return sodiumMg / SODIUM_MG_PER_SALT_G;
}

/** Lossless conversion from salt (g) to sodium (mg) without rounding. */
export function saltGToSodiumMg(saltG: number): number {
  assertNonNegativeFinite(saltG);
  return saltG * SODIUM_MG_PER_SALT_G;
}

/**
 * Lossless mass conversion between `g`, `mg`, and `µg`.
 * Throws `DomainError('INCOMPATIBLE_NUTRIENT_UNITS')` for energy or unknown units.
 */
export function convertMassUnit(
  value: number,
  fromUnit: NutrientUnit,
  toUnit: NutrientUnit,
): number {
  assertNonNegativeFinite(value);
  if (!isMassUnit(fromUnit) || !isMassUnit(toUnit)) {
    throw new DomainError('INCOMPATIBLE_NUTRIENT_UNITS');
  }
  if (fromUnit === toUnit) return value;
  const diff = MASS_SCALE_EXPONENT[fromUnit] - MASS_SCALE_EXPONENT[toUnit];
  if (diff > 0) {
    return value * 10 ** diff;
  }
  return value / 10 ** -diff;
}

/** Convert any `NutrientAmount` to a compatible target unit without rounding. */
export function convertNutrientAmount(
  amount: NutrientAmount,
  targetUnit: NutrientUnit,
): NutrientAmount {
  assertNonNegativeFinite(amount.value);
  if (amount.unit === targetUnit) {
    return { value: amount.value, unit: amount.unit };
  }
  if (isMassUnit(amount.unit) && isMassUnit(targetUnit)) {
    return {
      value: convertMassUnit(amount.value, amount.unit, targetUnit),
      unit: targetUnit,
    };
  }
  if (amount.unit === 'kcal' && targetUnit === 'kJ') {
    return { value: kcalToKj(amount.value), unit: 'kJ' };
  }
  if (amount.unit === 'kJ' && targetUnit === 'kcal') {
    return { value: kjToKcal(amount.value), unit: 'kcal' };
  }
  throw new DomainError('INCOMPATIBLE_NUTRIENT_UNITS');
}

/**
 * Scale every present nutrient by `factor` without rounding or inventing zeros for missing keys.
 * Rejects non-positive or non-finite factors with `DomainError('INVALID_SERVING')`.
 */
export function scaleNutrients(
  nutrients: Nutrients,
  factor: number,
): Nutrients {
  assertPositiveFiniteServing(factor);
  const parsed = nutrientsSchema.safeParse(nutrients);
  if (!parsed.success) {
    throw new DomainError('INVALID_NUTRIENT');
  }
  const scaled: Nutrients = {};
  for (const [key, amount] of Object.entries(parsed.data)) {
    scaled[key] = {
      value: amount.value * factor,
      unit: amount.unit,
    };
  }
  return scaled;
}

export interface CustomServingSelection {
  mode: 'custom';
  unit: 'g' | 'ml';
  amount: number;
}

export type ServingSelection =
  string | FoodServingOption | CustomServingSelection | undefined;

export interface ComputedServingNutrients {
  nutrients: Nutrients;
  serving: FoodServingOption;
  servingsCount: number;
  factor: number;
  grams: number | null;
  ml: number | null;
  servingDescription: string;
}

function isCustomServingSelection(
  value: ServingSelection,
): value is CustomServingSelection {
  return (
    typeof value === 'object' &&
    value !== null &&
    'mode' in value &&
    value.mode === 'custom'
  );
}

function defaultServingOf(
  food: Pick<CanonicalFoodItem, 'servings'>,
): FoodServingOption {
  const found =
    food.servings.find((option) => option.isDefault) ?? food.servings[0];
  if (!found) {
    throw new DomainError('INVALID_SERVING');
  }
  return found;
}

function optionQuantityInBaseUnit(
  food: Pick<CanonicalFoodItem, 'baseUnit' | 'servings'>,
  option: FoodServingOption,
): { baseAmount: number; grams: number | null; ml: number | null } {
  const grams =
    option.gramWeight ??
    (option.unit === 'g'
      ? option.amount
      : option.unit === 'oz'
        ? option.amount * OZ_TO_GRAMS
        : null);
  const ml = option.mlVolume ?? (option.unit === 'ml' ? option.amount : null);

  if (food.baseUnit === 'g') {
    if (grams === null || !Number.isFinite(grams) || grams <= 0) {
      throw new DomainError('INVALID_SERVING');
    }
    return { baseAmount: grams, grams, ml };
  }
  if (food.baseUnit === 'ml') {
    if (ml === null || !Number.isFinite(ml) || ml <= 0) {
      throw new DomainError('INVALID_SERVING');
    }
    return { baseAmount: ml, grams, ml };
  }
  // food.baseUnit === 'serving'
  if (option.unit === 'serving') {
    return { baseAmount: option.amount, grams, ml };
  }
  const reference = defaultServingOf(food);
  if (grams !== null && reference.gramWeight && reference.gramWeight > 0) {
    return {
      baseAmount: grams / reference.gramWeight,
      grams,
      ml,
    };
  }
  if (ml !== null && reference.mlVolume && reference.mlVolume > 0) {
    return {
      baseAmount: ml / reference.mlVolume,
      grams,
      ml,
    };
  }
  return { baseAmount: option.amount, grams, ml };
}

function formatServingsDescription(
  option: FoodServingOption,
  servingsCount: number,
  isCustom: boolean,
): string {
  if (isCustom) {
    const total = option.amount * servingsCount;
    return `${total} ${option.unit}`;
  }
  if (servingsCount === 1) {
    return option.label;
  }
  return `${servingsCount} × ${option.label}`;
}

/**
 * Compute scaled nutrients for a food given a serving ID, `FoodServingOption`,
 * custom gram/ml selection, or default serving, multiplied by `servingsCount`.
 */
export function computeServingNutrients(
  food: Pick<
    CanonicalFoodItem,
    'baseQuantity' | 'baseUnit' | 'nutrients' | 'servings'
  >,
  servingIdOrCustom?: ServingSelection,
  servingsCount = 1,
): ComputedServingNutrients {
  assertPositiveFiniteServing(food.baseQuantity);
  assertPositiveFiniteServing(servingsCount);

  if (isCustomServingSelection(servingIdOrCustom)) {
    assertPositiveFiniteServing(servingIdOrCustom.amount);
    const customOption: FoodServingOption = {
      id: `custom-${servingIdOrCustom.unit}`,
      label: `${servingIdOrCustom.amount} ${servingIdOrCustom.unit}`,
      unit: servingIdOrCustom.unit,
      amount: servingIdOrCustom.amount,
      ...(servingIdOrCustom.unit === 'g'
        ? { gramWeight: servingIdOrCustom.amount }
        : { mlVolume: servingIdOrCustom.amount }),
    };

    const { baseAmount, grams, ml } = optionQuantityInBaseUnit(
      food,
      customOption,
    );
    const factor = (baseAmount * servingsCount) / food.baseQuantity;
    return {
      nutrients: scaleNutrients(food.nutrients, factor),
      serving: customOption,
      servingsCount,
      factor,
      grams: grams !== null ? grams * servingsCount : null,
      ml: ml !== null ? ml * servingsCount : null,
      servingDescription: formatServingsDescription(
        customOption,
        servingsCount,
        true,
      ),
    };
  }

  let option: FoodServingOption;
  if (servingIdOrCustom === undefined) {
    option = defaultServingOf(food);
  } else if (typeof servingIdOrCustom === 'string') {
    const found = food.servings.find((s) => s.id === servingIdOrCustom);
    if (!found) {
      throw new DomainError('INVALID_SERVING');
    }
    option = found;
  } else {
    const parsedOption = foodServingOptionSchema.safeParse(servingIdOrCustom);
    if (!parsedOption.success) {
      throw new DomainError('INVALID_SERVING');
    }
    option = parsedOption.data;
  }

  const { baseAmount, grams, ml } = optionQuantityInBaseUnit(food, option);
  const factor = (baseAmount * servingsCount) / food.baseQuantity;

  return {
    nutrients: scaleNutrients(food.nutrients, factor),
    serving: { ...option },
    servingsCount,
    factor,
    grams: grams !== null ? grams * servingsCount : null,
    ml: ml !== null ? ml * servingsCount : null,
    servingDescription: formatServingsDescription(option, servingsCount, false),
  };
}

export interface BuiltFoodSnapshot {
  snapshot: FoodSnapshot;
  nutrients: Nutrients;
  serving: FoodServingOption;
  servingsCount: number;
  factor: number;
  grams: number | null;
  ml: number | null;
  servingDescription: string;
}

function readCanonicalValue(
  nutrients: Nutrients,
  key: CanonicalNutrientKey,
): number | undefined {
  const entry = nutrients[key];
  if (!entry) return undefined;
  const targetUnit = CANONICAL_NUTRIENT_UNITS[key];
  if (entry.unit === targetUnit) return entry.value;
  return convertNutrientAmount(entry, targetUnit).value;
}

/**
 * Build a complete immutable `FoodSnapshot` and scaled `Nutrients` map compatible
 * with `FoodDiaryEntry`. Unknown nutrients remain `undefined` (never coerced to 0).
 */
export function buildFoodSnapshot(
  food: Pick<
    CanonicalFoodItem,
    'name' | 'brand' | 'baseQuantity' | 'baseUnit' | 'nutrients' | 'servings'
  >,
  servingOption?: ServingSelection,
  servingsCount = 1,
): BuiltFoodSnapshot {
  const computed = computeServingNutrients(food, servingOption, servingsCount);
  const nutrientsCopy: Nutrients = {};
  for (const [key, amount] of Object.entries(computed.nutrients)) {
    nutrientsCopy[key] = { value: amount.value, unit: amount.unit };
  }

  const calories =
    readCanonicalValue(nutrientsCopy, 'energy_kcal') ??
    (nutrientsCopy.energy_kj
      ? kjToKcal(nutrientsCopy.energy_kj.value)
      : undefined);
  const protein = readCanonicalValue(nutrientsCopy, 'protein');
  const carbs = readCanonicalValue(nutrientsCopy, 'carbohydrates');
  const fat = readCanonicalValue(nutrientsCopy, 'fat');
  const fiberG = readCanonicalValue(nutrientsCopy, 'fiber');
  const sugarG = readCanonicalValue(nutrientsCopy, 'sugars');
  const sodiumMg =
    readCanonicalValue(nutrientsCopy, 'sodium') ??
    (nutrientsCopy.salt
      ? saltGToSodiumMg(readCanonicalValue(nutrientsCopy, 'salt') ?? 0)
      : undefined);
  const sugarAlcoholsG = readCanonicalValue(nutrientsCopy, 'sugar_alcohols');

  const snapshot = foodSnapshotSchema.parse({
    name: food.name,
    ...(food.brand ? { brand: food.brand } : {}),
    ...(calories !== undefined ? { calories } : {}),
    ...(protein !== undefined ? { protein } : {}),
    ...(carbs !== undefined ? { carbs } : {}),
    ...(fat !== undefined ? { fat } : {}),
    ...(fiberG !== undefined ? { fiberG } : {}),
    ...(sugarG !== undefined ? { sugarG } : {}),
    ...(sodiumMg !== undefined ? { sodiumMg } : {}),
    ...(sugarAlcoholsG !== undefined ? { sugarAlcoholsG } : {}),
    nutrientValues: nutrientsToNutrientValues(nutrientsCopy),
    nutrients: nutrientsCopy,
  });

  return {
    snapshot,
    nutrients: computed.nutrients,
    serving: computed.serving,
    servingsCount: computed.servingsCount,
    factor: computed.factor,
    grams: computed.grams,
    ml: computed.ml,
    servingDescription: computed.servingDescription,
  };
}
