import { z } from 'zod';
import { nutrientsSchema, type Nutrients } from '../../types/entities';
import { KCAL_TO_KJ_FACTOR, SODIUM_MG_PER_SALT_G } from './nutrients';

/** Values stay unrounded. Missing nutrients stay missing, never implicitly zero. */
export function snapshotForGrams(per100g: Nutrients, grams: number): Nutrients {
  z.number().finite().positive().parse(grams);
  const validated = nutrientsSchema.parse(per100g);
  return Object.fromEntries(
    Object.entries(validated).map(([key, nutrient]) => [
      key,
      {
        ...nutrient,
        value: (nutrient.value * grams) / 100,
      },
    ]),
  );
}
export function gramsForServings(
  servings: number,
  gramsPerServing: number,
): number {
  z.number().finite().positive().parse(servings);
  z.number().finite().positive().parse(gramsPerServing);
  return servings * gramsPerServing;
}
const gramFactors = { g: 1, mg: 0.001, µg: 0.000001 } as const;
const energyFactors = { kcal: KCAL_TO_KJ_FACTOR, kJ: 1 } as const;
export function nutrientTotals(snapshots: Nutrients[]): Nutrients {
  const result: Nutrients = {};
  for (const snapshot of snapshots) {
    const validated = nutrientsSchema.parse(snapshot);
    const entries: [string, Nutrients[string]][] = Object.entries(validated);
    if (!validated.energy_kcal && validated.energy_kj) {
      const kj = validated.energy_kj;
      if (kj.unit in energyFactors) {
        entries.push([
          'energy_kcal',
          {
            value:
              (kj.value *
                energyFactors[kj.unit as keyof typeof energyFactors]) /
              energyFactors.kcal,
            unit: 'kcal',
          },
        ]);
      }
    }
    if (!validated.sodium && validated.salt) {
      const salt = validated.salt;
      if (salt.unit in gramFactors) {
        const saltGrams =
          salt.value * gramFactors[salt.unit as keyof typeof gramFactors];
        entries.push([
          'sodium',
          { value: saltGrams * SODIUM_MG_PER_SALT_G, unit: 'mg' },
        ]);
      }
    }
    for (const [key, nutrient] of entries) {
      const existing = result[key];
      if (!existing) {
        result[key] = { ...nutrient };
        continue;
      }
      if (existing.unit === nutrient.unit) existing.value += nutrient.value;
      else if (existing.unit in gramFactors && nutrient.unit in gramFactors) {
        existing.value +=
          (nutrient.value *
            gramFactors[nutrient.unit as keyof typeof gramFactors]) /
          gramFactors[existing.unit as keyof typeof gramFactors];
      } else if (
        existing.unit in energyFactors &&
        nutrient.unit in energyFactors
      ) {
        existing.value +=
          (nutrient.value *
            energyFactors[nutrient.unit as keyof typeof energyFactors]) /
          energyFactors[existing.unit as keyof typeof energyFactors];
      } else throw new Error('INCOMPATIBLE_NUTRIENT_UNITS');
    }
  }
  return result;
}
export function localDiaryDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
