import { RECIPE_LIBRARY_ITEMS } from '../data/recipeLibrary';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';
import type {
  MealPlanBudgetLevel,
  RecipeLibraryItem,
} from '../types/planningPhotos';

export interface RecipeLibraryFilter {
  query?: string;
  mealSlot?: string;
  dietaryPreferences?: readonly string[];
  allergensExcluded?: readonly string[];
  maxPrepMinutes?: number;
  budgetLevel?: MealPlanBudgetLevel;
}

const BUDGET_RANK: Record<MealPlanBudgetLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  FLEXIBLE: 3,
};

const ALLERGEN_ALIASES: Record<string, string> = {
  gluten: 'gluten',
  wheat: 'gluten',
  ble: 'gluten',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  lait: 'dairy',
  produits_laitiers: 'dairy',
  egg: 'eggs',
  eggs: 'eggs',
  oeuf: 'eggs',
  oeufs: 'eggs',
  fish: 'fish',
  poisson: 'fish',
  shellfish: 'shellfish',
  crustaceans: 'shellfish',
  crustaces: 'shellfish',
  shrimp: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soja: 'soy',
  tree_nuts: 'tree_nuts',
  tree_nut: 'tree_nuts',
  nuts: 'tree_nuts',
  nut: 'tree_nuts',
  almonds: 'tree_nuts',
  fruits_a_coque: 'tree_nuts',
  noix: 'tree_nuts',
  peanut: 'peanuts',
  peanuts: 'peanuts',
  arachide: 'peanuts',
  arachides: 'peanuts',
  cacahuete: 'peanuts',
  cacahuetes: 'peanuts',
  sesame: 'sesame',
  tahini: 'sesame',
};

const DIETARY_ALIASES: Record<string, string> = {
  high_protein: 'high_protein',
  protein: 'high_protein',
  riche_en_proteines: 'high_protein',
  vegetarian: 'vegetarian',
  vegetarien: 'vegetarian',
  vegan: 'vegan',
  vegetalien: 'vegan',
  plant_based: 'vegan',
  gluten_free: 'gluten_free',
  sans_gluten: 'gluten_free',
  dairy_free: 'dairy_free',
  sans_lactose: 'dairy_free',
  sans_lait: 'dairy_free',
  balanced: 'balanced',
  equilibre: 'balanced',
};

function normalizeToken(raw: string): string {
  return normalizeFoodSearchText(raw)
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Normalize allergen names across FR/EN aliases so exclusion is strict and consistent. */
export function normalizeAllergenTag(raw: string): string {
  const token = normalizeToken(raw);
  return ALLERGEN_ALIASES[token] ?? token;
}

/** Normalize dietary preference tags across FR/EN aliases. */
export function normalizeDietaryTag(raw: string): string {
  const token = normalizeToken(raw);
  return DIETARY_ALIASES[token] ?? token;
}

/** Normalize meal slot identifiers (e.g. `snack` -> `SNACKS`). */
export function normalizeMealSlotKey(raw: string): string {
  const upper = normalizeToken(raw).toUpperCase();
  if (upper === 'SNACK' || upper === 'COLLATION' || upper === 'COLLATIONS') {
    return 'SNACKS';
  }
  if (upper === 'PETIT_DEJEUNER') return 'BREAKFAST';
  if (upper === 'DEJEUNER') return 'LUNCH';
  if (upper === 'DINER') return 'DINNER';
  return upper;
}

/** Return every curated recipe in the offline recipe library (§118). */
export function listRecipeLibrary(): RecipeLibraryItem[] {
  return [...RECIPE_LIBRARY_ITEMS];
}

/** Fetch a single curated recipe by ID, or `null` if not found (§118). */
export function getRecipeLibraryItem(id: string): RecipeLibraryItem | null {
  const trimmed = id.trim();
  if (!trimmed) return null;
  return RECIPE_LIBRARY_ITEMS.find((item) => item.id === trimmed) ?? null;
}

/**
 * Filter curated recipes offline with strict allergen exclusion (§118).
 * Any recipe carrying an excluded allergen is unconditionally omitted.
 */
export function filterRecipeLibrary(
  filter: RecipeLibraryFilter = {},
  items: readonly RecipeLibraryItem[] = RECIPE_LIBRARY_ITEMS,
): RecipeLibraryItem[] {
  const normalizedQuery = filter.query
    ? normalizeFoodSearchText(filter.query)
    : '';
  const targetSlot = filter.mealSlot
    ? normalizeMealSlotKey(filter.mealSlot)
    : '';
  const requiredDietary = (filter.dietaryPreferences ?? [])
    .map(normalizeDietaryTag)
    .filter((tag) => tag.length > 0);
  const excludedAllergens = new Set(
    (filter.allergensExcluded ?? [])
      .map(normalizeAllergenTag)
      .filter((tag) => tag.length > 0),
  );
  const maxPrep =
    filter.maxPrepMinutes !== undefined &&
    Number.isFinite(filter.maxPrepMinutes) &&
    filter.maxPrepMinutes >= 0
      ? filter.maxPrepMinutes
      : undefined;
  const maxBudgetRank = filter.budgetLevel
    ? BUDGET_RANK[filter.budgetLevel]
    : undefined;

  return items.filter((recipe) => {
    // 1. Strict allergen exclusion: never return any recipe containing an excluded allergen.
    if (excludedAllergens.size > 0) {
      for (const allergen of recipe.allergens) {
        if (excludedAllergens.has(normalizeAllergenTag(allergen))) {
          return false;
        }
      }
    }

    // 2. Budget ceiling (LOW <= MEDIUM <= FLEXIBLE).
    if (
      maxBudgetRank !== undefined &&
      BUDGET_RANK[recipe.budgetLevel] > maxBudgetRank
    ) {
      return false;
    }

    // 3. Prep time ceiling.
    if (maxPrep !== undefined && recipe.prepMinutes > maxPrep) {
      return false;
    }

    // 4. Meal slot match.
    if (targetSlot) {
      const slots = recipe.mealSlots.map(normalizeMealSlotKey);
      if (!slots.includes(targetSlot)) {
        return false;
      }
    }

    // 5. Dietary preferences (all requested preferences must match).
    if (requiredDietary.length > 0) {
      const recipeTags = new Set(recipe.dietaryTags.map(normalizeDietaryTag));
      for (const required of requiredDietary) {
        if (!recipeTags.has(required)) {
          return false;
        }
      }
    }

    // 6. Text query match across FR/EN titles, descriptions, tags, and ingredients.
    if (normalizedQuery) {
      const haystack = normalizeFoodSearchText(
        [
          recipe.title,
          recipe.titleFr,
          recipe.titleEn,
          recipe.descriptionFr,
          recipe.descriptionEn,
          ...recipe.dietaryTags,
          ...recipe.ingredients.flatMap((ingredient) => [
            ingredient.name,
            ingredient.normalizedName,
          ]),
        ].join(' '),
      );
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}
