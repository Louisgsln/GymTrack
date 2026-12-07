import type {
  CanonicalFoodItem,
  FoodProviderId,
  FoodQualityLabel,
  NutrientAmount,
  Nutrients,
} from '../../types/nutrition';
import {
  convertMassUnit,
  kjToKcal,
  NUTRIENT_REGISTRY,
  sodiumMgToSaltG,
} from './nutrients';

export type FoodQualityWarning =
  | 'MISSING_ENERGY'
  | 'MISSING_MACROS'
  | 'ATWATER_ENERGY_MISMATCH'
  | 'MACROS_EXCEED_BASE_QUANTITY'
  | 'SATURATED_FAT_EXCEEDS_FAT'
  | 'TRANS_FAT_EXCEEDS_FAT'
  | 'SUGARS_EXCEED_CARBS'
  | 'ADDED_SUGARS_EXCEED_SUGARS'
  | 'SODIUM_SALT_MISMATCH';

export interface FoodQualityAssessment {
  score: number;
  label: FoodQualityLabel;
  warnings: FoodQualityWarning[];
}

export type FoodQualityInput = Pick<
  CanonicalFoodItem,
  'provider' | 'baseQuantity' | 'baseUnit' | 'nutrients' | 'servings'
> &
  Partial<
    Pick<CanonicalFoodItem, 'verifiedSource' | 'brand' | 'category' | 'barcode'>
  >;

const LABEL_BASELINE: Record<FoodQualityLabel, number> = {
  VERIFIED: 85,
  TRUSTED: 75,
  COMMUNITY: 60,
  PERSONAL: 65,
};

/** Honest source-grounded quality label (never inflates community/personal foods to VERIFIED). */
export function deriveFoodQualityLabel(
  provider: FoodProviderId,
  verifiedSource?: boolean,
): FoodQualityLabel {
  switch (provider) {
    case 'CUSTOM':
      return 'PERSONAL';
    case 'OPEN_FOOD_FACTS':
      return 'COMMUNITY';
    case 'INTERNAL':
      return verifiedSource === false ? 'TRUSTED' : 'VERIFIED';
    case 'USDA':
      return verifiedSource ? 'VERIFIED' : 'TRUSTED';
    case 'RESTAURANT':
      return 'TRUSTED';
  }
}

function massInGrams(amount: NutrientAmount | undefined): number | undefined {
  if (!amount) return undefined;
  if (amount.unit === 'g' || amount.unit === 'mg' || amount.unit === 'µg') {
    return convertMassUnit(amount.value, amount.unit, 'g');
  }
  return undefined;
}

function massInMilligrams(
  amount: NutrientAmount | undefined,
): number | undefined {
  if (!amount) return undefined;
  if (amount.unit === 'g' || amount.unit === 'mg' || amount.unit === 'µg') {
    return convertMassUnit(amount.value, amount.unit, 'mg');
  }
  return undefined;
}

function reportedEnergyKcal(nutrients: Nutrients): number | undefined {
  if (nutrients.energy_kcal) {
    return nutrients.energy_kcal.unit === 'kJ'
      ? kjToKcal(nutrients.energy_kcal.value)
      : nutrients.energy_kcal.value;
  }
  if (nutrients.energy_kj) {
    return nutrients.energy_kj.unit === 'kcal'
      ? nutrients.energy_kj.value
      : kjToKcal(nutrients.energy_kj.value);
  }
  return undefined;
}

/**
 * Evaluate food data completeness and non-blocking plausibility anomalies.
 * Returns an integer score (0..100), honest source label, and structured warnings.
 */
export function computeFoodQuality(
  food: FoodQualityInput,
): FoodQualityAssessment {
  const label = deriveFoodQualityLabel(food.provider, food.verifiedSource);
  const warnings: FoodQualityWarning[] = [];
  let score = LABEL_BASELINE[label];

  const nutrients = food.nutrients;
  const kcal = reportedEnergyKcal(nutrients);
  const protein = massInGrams(nutrients.protein);
  const carbs = massInGrams(nutrients.carbohydrates);
  const fat = massInGrams(nutrients.fat);
  const fiber = massInGrams(nutrients.fiber);
  const sugars = massInGrams(nutrients.sugars);
  const addedSugars = massInGrams(nutrients.added_sugars);
  const saturatedFat = massInGrams(nutrients.saturated_fat);
  const transFat = massInGrams(nutrients.trans_fat);
  const sodiumMg = massInMilligrams(nutrients.sodium);
  const saltG = massInGrams(nutrients.salt);

  // Completeness signals
  if (kcal === undefined) {
    warnings.push('MISSING_ENERGY');
    score -= 15;
  }

  const hasAllCoreMacros =
    protein !== undefined && carbs !== undefined && fat !== undefined;
  if (!hasAllCoreMacros) {
    warnings.push('MISSING_MACROS');
    score -= 10;
  } else {
    score += 5;
  }

  // Micronutrient & breakdown richness bonus
  let microCount = 0;
  for (const key of Object.keys(nutrients)) {
    const def = (
      NUTRIENT_REGISTRY as Record<string, { category: string } | undefined>
    )[key];
    if (
      def &&
      (def.category === 'mineral' ||
        def.category === 'vitamin' ||
        def.category === 'fat_breakdown' ||
        key === 'fiber')
    ) {
      microCount += 1;
    }
  }
  if (microCount >= 6) score += 7;
  else if (microCount >= 3) score += 4;
  else if (microCount >= 1) score += 2;

  if (food.servings.length >= 2) {
    score += 2;
  }
  if (food.category || food.brand) {
    score += 1;
  }

  // Non-blocking plausibility checks
  if (kcal !== undefined && hasAllCoreMacros) {
    // Check both US total-carb Atwater (4/4/9) and fiber-adjusted Atwater (2 kcal/g fiber)
    // so legitimate high-fiber whole foods are not false-flagged.
    const standardEstimate = protein * 4 + carbs * 4 + fat * 9;
    const fiberAdjustedEstimate =
      fiber !== undefined && fiber <= carbs
        ? protein * 4 + (carbs - fiber) * 4 + fiber * 2 + fat * 9
        : standardEstimate;
    const euAvailableCarbEstimate =
      fiber !== undefined
        ? protein * 4 + carbs * 4 + fiber * 2 + fat * 9
        : standardEstimate;

    const candidates = [
      standardEstimate,
      fiberAdjustedEstimate,
      euAvailableCarbEstimate,
    ];
    let minRelativeDiff = Number.POSITIVE_INFINITY;
    for (const estimate of candidates) {
      const denom = Math.max(kcal, estimate);
      if (denom < 20) {
        minRelativeDiff = 0;
        break;
      }
      const diff = Math.abs(kcal - estimate) / denom;
      if (diff < minRelativeDiff) minRelativeDiff = diff;
    }

    if (minRelativeDiff > 0.25) {
      warnings.push('ATWATER_ENERGY_MISMATCH');
      score -= 20;
    }
  }

  if (
    (food.baseUnit === 'g' || food.baseUnit === 'ml') &&
    food.baseQuantity > 0
  ) {
    const macroSum = (protein ?? 0) + (carbs ?? 0) + (fat ?? 0);
    if (macroSum > food.baseQuantity * 1.1) {
      warnings.push('MACROS_EXCEED_BASE_QUANTITY');
      score -= 25;
    }
  }

  if (saturatedFat !== undefined && fat !== undefined) {
    if (saturatedFat > fat * 1.05 + 0.1) {
      warnings.push('SATURATED_FAT_EXCEEDS_FAT');
      score -= 15;
    }
  }

  if (transFat !== undefined && fat !== undefined) {
    if (transFat > fat * 1.05 + 0.1) {
      warnings.push('TRANS_FAT_EXCEEDS_FAT');
      score -= 15;
    }
  }

  if (sugars !== undefined && carbs !== undefined) {
    if (sugars > carbs * 1.05 + 0.1) {
      warnings.push('SUGARS_EXCEED_CARBS');
      score -= 15;
    }
  }

  if (addedSugars !== undefined && sugars !== undefined) {
    if (addedSugars > sugars * 1.05 + 0.1) {
      warnings.push('ADDED_SUGARS_EXCEED_SUGARS');
      score -= 10;
    }
  }

  if (sodiumMg !== undefined && saltG !== undefined) {
    const expectedSalt = sodiumMgToSaltG(sodiumMg);
    if (Math.abs(saltG - expectedSalt) > Math.max(0.25, expectedSalt * 0.25)) {
      warnings.push('SODIUM_SALT_MISMATCH');
      score -= 10;
    }
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score: clampedScore,
    label,
    warnings,
  };
}
