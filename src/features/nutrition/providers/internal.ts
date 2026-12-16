import {
  CIQUAL_PUBLISHED_AT,
  ciqualSearchEntries,
  ciqualSeed,
} from '../../../data/ciqual';
import {
  EXTENDED_FOOD_SEEDS,
  type InternalFoodSeed,
} from '../../../data/foodCatalogExtended';
import {
  canonicalFoodItemSchema,
  type CanonicalFoodItem,
} from '../../../types/nutrition';
import { computeFoodQuality } from '../quality';
import {
  STARTER_BONUS,
  buildFoodQuery,
  foodMatchScore,
  getCachedFoodTextIndex,
  indexFoodText,
  inferFrenchHouseholdServings,
  type FoodTextIndex,
} from './matching';
import {
  normalizeBarcode,
  type FoodProvider,
  type ProviderLookupOptions,
  type ProviderResult,
  type ProviderSearchOptions,
} from './types';

const CATALOG_TIMESTAMP = '2026-01-01T00:00:00.000Z';

function kcal(value: number) {
  return { value, unit: 'kcal' as const };
}
function g(value: number) {
  return { value, unit: 'g' as const };
}
function mg(value: number) {
  return { value, unit: 'mg' as const };
}
function mcg(value: number) {
  return { value, unit: 'µg' as const };
}

function buildInternalItem(
  seed: InternalFoodSeed & { description?: string },
  timestamp = CATALOG_TIMESTAMP,
): CanonicalFoodItem {
  const baseUnit = seed.baseUnit ?? 'g';
  const quality = computeFoodQuality({
    provider: 'INTERNAL',
    verifiedSource: true,
    baseQuantity: 100,
    baseUnit,
    nutrients: seed.nutrients,
    servings: seed.servings,
    brand: seed.brand,
    category: seed.category,
    barcode: seed.barcode,
  });

  return canonicalFoodItemSchema.parse({
    id: `internal:${seed.id}`,
    externalId: seed.id,
    provider: 'INTERNAL',
    ...(seed.barcode ? { barcode: seed.barcode } : {}),
    name: seed.name,
    ...(seed.description ? { description: seed.description } : {}),
    ...(seed.brand ? { brand: seed.brand } : {}),
    aliases: seed.aliases,
    ...(seed.category ? { category: seed.category } : {}),
    language: 'fr',
    baseQuantity: 100,
    baseUnit,
    nutrients: seed.nutrients,
    servings: seed.servings,
    qualityScore: quality.score,
    qualityLabel: quality.label,
    verifiedSource: true,
    allergens: seed.allergens,
    dietaryTags: seed.dietaryTags,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

const INTERNAL_FOOD_SEEDS: readonly InternalFoodSeed[] = [
  {
    id: 'chicken-breast-cooked',
    name: 'Blanc de poulet cuit',
    aliases: [
      'Poulet',
      'Chicken breast',
      'Grilled chicken breast',
      'Poulet grille',
    ],
    category: 'poultry',
    nutrients: {
      energy_kcal: kcal(165),
      protein: g(31),
      carbohydrates: g(0),
      fat: g(3.6),
      saturated_fat: g(1),
      cholesterol: mg(85),
      sodium: mg(74),
      potassium: mg(256),
      phosphorus: mg(228),
      vitamin_b3: mg(13.7),
      vitamin_b6: mg(0.6),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'fillet',
        label: '1 filet (150 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 150,
      },
    ],
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'salmon-cooked',
    name: 'Saumon cuit',
    aliases: ['Atlantic salmon', 'Baked salmon', 'Saumon atlantique'],
    category: 'fish',
    nutrients: {
      energy_kcal: kcal(206),
      protein: g(22.1),
      carbohydrates: g(0),
      fat: g(12.4),
      saturated_fat: g(2.5),
      polyunsaturated_fat: g(4.4),
      cholesterol: mg(63),
      sodium: mg(61),
      potassium: mg(384),
      vitamin_d: mcg(13.1),
      vitamin_b12: mcg(2.8),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'pave',
        label: '1 pavé (140 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 140,
      },
    ],
    allergens: ['fish'],
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'whole-egg',
    name: 'Oeuf entier',
    aliases: ['Whole egg', 'Egg', 'Oeuf', 'Oeufs'],
    category: 'eggs',
    nutrients: {
      energy_kcal: kcal(143),
      protein: g(12.6),
      carbohydrates: g(0.7),
      fat: g(9.5),
      saturated_fat: g(3.1),
      cholesterol: mg(372),
      sodium: mg(142),
      calcium: mg(56),
      iron: mg(1.8),
      vitamin_d: mcg(2),
      vitamin_b12: mcg(0.9),
    },
    servings: [
      {
        id: 'piece',
        label: '1 œuf moyen (50 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 50,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['eggs'],
    dietaryTags: ['vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'egg-whites',
    name: "Blanc d'oeuf",
    aliases: ['Egg whites', 'Liquid egg white', 'Blancs doeufs'],
    category: 'eggs',
    nutrients: {
      energy_kcal: kcal(52),
      protein: g(10.9),
      carbohydrates: g(0.7),
      fat: g(0.2),
      sodium: mg(166),
      potassium: mg(163),
      magnesium: mg(11),
      vitamin_b2: mg(0.44),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'piece',
        label: '1 blanc (33 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 33,
      },
    ],
    allergens: ['eggs'],
    dietaryTags: ['vegetarian', 'high_protein', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'lean-ground-beef-5',
    name: 'Steak haché 5% MG cuit',
    aliases: ['Lean ground beef 95/5', 'Ground beef', 'Boeuf haché 5%'],
    category: 'meat',
    nutrients: {
      energy_kcal: kcal(164),
      protein: g(26.1),
      carbohydrates: g(0),
      fat: g(6.2),
      saturated_fat: g(2.6),
      cholesterol: mg(78),
      sodium: mg(66),
      iron: mg(2.8),
      zinc: mg(6.3),
      vitamin_b12: mcg(2.5),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'patty',
        label: '1 steak (125 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 125,
      },
    ],
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'tuna-in-water',
    name: 'Thon au naturel égoutté',
    aliases: ['Canned tuna in water', 'Tuna', 'Thon en boîte'],
    category: 'fish',
    nutrients: {
      energy_kcal: kcal(116),
      protein: g(25.5),
      carbohydrates: g(0),
      fat: g(0.8),
      saturated_fat: g(0.2),
      sodium: mg(247),
      potassium: mg(237),
      phosphorus: mg(163),
      vitamin_b12: mcg(3),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'can',
        label: '1 boîte égouttée (140 g)',
        unit: 'package',
        amount: 1,
        gramWeight: 140,
      },
    ],
    allergens: ['fish'],
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'greek-yogurt-0',
    name: 'Yaourt grec 0%',
    aliases: ['Nonfat Greek yogurt', 'Greek yogurt', 'Yaourt grec nature 0%'],
    category: 'dairy',
    nutrients: {
      energy_kcal: kcal(59),
      protein: g(10.2),
      carbohydrates: g(3.6),
      sugars: g(3.2),
      fat: g(0.4),
      saturated_fat: g(0.1),
      sodium: mg(36),
      calcium: mg(110),
      potassium: mg(141),
      vitamin_b12: mcg(0.75),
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
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['milk'],
    dietaryTags: ['vegetarian', 'high_protein', 'gluten_free'],
  },
  {
    id: 'skyr-plain',
    name: 'Skyr nature',
    aliases: ['Plain skyr', 'Skyr'],
    category: 'dairy',
    nutrients: {
      energy_kcal: kcal(63),
      protein: g(11),
      carbohydrates: g(4),
      sugars: g(4),
      fat: g(0.2),
      saturated_fat: g(0.1),
      sodium: mg(40),
      calcium: mg(120),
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
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['milk'],
    dietaryTags: ['vegetarian', 'high_protein', 'gluten_free'],
  },
  {
    id: 'fromage-blanc-3',
    name: 'Fromage blanc 3% MG',
    aliases: ['Cottage cheese low fat', 'Fromage blanc', 'Quark'],
    category: 'dairy',
    nutrients: {
      energy_kcal: kcal(75),
      protein: g(7.8),
      carbohydrates: g(4.2),
      sugars: g(4.2),
      fat: g(3),
      saturated_fat: g(1.9),
      sodium: mg(42),
      calcium: mg(115),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'bowl',
        label: '1 bol (200 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 200,
      },
    ],
    allergens: ['milk'],
    dietaryTags: ['vegetarian', 'gluten_free'],
  },
  {
    id: 'whole-milk',
    name: 'Lait entier',
    aliases: ['Whole milk', 'Milk', 'Lait'],
    category: 'dairy',
    baseUnit: 'ml',
    nutrients: {
      energy_kcal: kcal(61),
      protein: g(3.2),
      carbohydrates: g(4.8),
      sugars: g(4.8),
      fat: g(3.3),
      saturated_fat: g(1.9),
      sodium: mg(43),
      calcium: mg(113),
      potassium: mg(132),
      vitamin_b12: mcg(0.45),
    },
    servings: [
      {
        id: 'cup',
        label: '1 verre (250 ml)',
        unit: 'cup',
        amount: 1,
        mlVolume: 250,
        isDefault: true,
      },
      { id: '100ml', label: '100 ml', unit: 'ml', amount: 100, mlVolume: 100 },
    ],
    allergens: ['milk'],
    dietaryTags: ['vegetarian', 'gluten_free'],
  },
  {
    id: 'whey-isolate',
    name: 'Whey protéine isolat',
    aliases: ['Whey protein isolate', 'Whey protein', 'Protein powder'],
    category: 'supplements',
    nutrients: {
      energy_kcal: kcal(372),
      protein: g(85),
      carbohydrates: g(3.5),
      sugars: g(1.5),
      fat: g(1.8),
      saturated_fat: g(1),
      sodium: mg(180),
      calcium: mg(450),
    },
    servings: [
      {
        id: 'scoop',
        label: '1 dose (30 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 30,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['milk'],
    dietaryTags: ['vegetarian', 'high_protein', 'gluten_free'],
  },
  {
    id: 'firm-tofu',
    name: 'Tofu ferme',
    aliases: ['Firm tofu', 'Tofu', 'Tofu nature'],
    category: 'plant_protein',
    nutrients: {
      energy_kcal: kcal(144),
      protein: g(15.8),
      carbohydrates: g(2.8),
      fiber: g(2.3),
      fat: g(8.7),
      saturated_fat: g(1.3),
      sodium: mg(14),
      calcium: mg(350),
      iron: mg(2.7),
      magnesium: mg(58),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'block',
        label: '1 portion (125 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 125,
      },
    ],
    allergens: ['soy'],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'rolled-oats',
    name: "Flocons d'avoine",
    aliases: ['Rolled oats', 'Oats', 'Oatmeal dry', 'Avoine'],
    category: 'grains',
    nutrients: {
      energy_kcal: kcal(379),
      protein: g(13.2),
      carbohydrates: g(67.7),
      fiber: g(10.1),
      sugars: g(1),
      fat: g(6.5),
      saturated_fat: g(1.1),
      sodium: mg(6),
      iron: mg(4.3),
      magnesium: mg(138),
      zinc: mg(3.6),
    },
    servings: [
      {
        id: 'bowl',
        label: '1 bol (50 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 50,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (80 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 80,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['gluten'],
    dietaryTags: ['vegan', 'vegetarian', 'dairy_free'],
  },
  {
    id: 'white-rice-cooked',
    name: 'Riz blanc cuit',
    aliases: [
      'Riz',
      'Rice',
      'Cooked white rice',
      'Basmati rice cooked',
      'Riz basmati cuit',
      'White rice',
    ],
    category: 'grains',
    nutrients: {
      energy_kcal: kcal(130),
      protein: g(2.7),
      carbohydrates: g(28.2),
      fiber: g(0.4),
      sugars: g(0.1),
      fat: g(0.3),
      sodium: mg(1),
      potassium: mg(35),
      magnesium: mg(12),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (160 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 160,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'brown-rice-cooked',
    name: 'Riz complet cuit',
    aliases: ['Cooked brown rice', 'Brown rice', 'Whole grain rice'],
    category: 'grains',
    nutrients: {
      energy_kcal: kcal(123),
      protein: g(2.7),
      carbohydrates: g(25.6),
      fiber: g(1.6),
      sugars: g(0.2),
      fat: g(1),
      sodium: mg(4),
      magnesium: mg(39),
      phosphorus: mg(103),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (165 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 165,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'whole-wheat-pasta-cooked',
    name: 'Pâtes complètes cuites',
    aliases: ['Whole wheat pasta cooked', 'Pasta', 'Pâtes'],
    category: 'grains',
    nutrients: {
      energy_kcal: kcal(124),
      protein: g(5.3),
      carbohydrates: g(26.5),
      fiber: g(3.9),
      sugars: g(0.8),
      fat: g(0.5),
      sodium: mg(3),
      iron: mg(1.1),
      magnesium: mg(30),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (140 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 140,
      },
    ],
    allergens: ['gluten'],
    dietaryTags: ['vegan', 'vegetarian', 'dairy_free'],
  },
  {
    id: 'whole-wheat-bread',
    name: 'Pain complet',
    aliases: ['Whole wheat bread', 'Wholemeal bread', 'Bread'],
    category: 'bakery',
    nutrients: {
      energy_kcal: kcal(247),
      protein: g(10.7),
      carbohydrates: g(43.1),
      fiber: g(6.8),
      sugars: g(4.3),
      fat: g(3.4),
      saturated_fat: g(0.7),
      sodium: mg(450),
      iron: mg(2.5),
      magnesium: mg(75),
    },
    servings: [
      {
        id: 'slice',
        label: '1 tranche (35 g)',
        unit: 'slice',
        amount: 1,
        gramWeight: 35,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['gluten'],
    dietaryTags: ['vegan', 'vegetarian', 'dairy_free'],
  },
  {
    id: 'sweet-potato-baked',
    name: 'Patate douce cuite',
    aliases: ['Baked sweet potato', 'Sweet potato'],
    category: 'vegetables',
    nutrients: {
      energy_kcal: kcal(90),
      protein: g(2),
      carbohydrates: g(20.7),
      fiber: g(3.3),
      sugars: g(6.5),
      fat: g(0.2),
      sodium: mg(36),
      potassium: mg(475),
      vitamin_a: mcg(961),
      vitamin_c: mg(19.6),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'medium',
        label: '1 patate moyenne (150 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 150,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'potato-boiled',
    name: 'Pomme de terre cuite',
    aliases: ['Boiled potato', 'White potato', 'Potato', 'Pommes de terre'],
    category: 'vegetables',
    nutrients: {
      energy_kcal: kcal(86),
      protein: g(1.9),
      carbohydrates: g(20),
      fiber: g(1.8),
      sugars: g(0.9),
      fat: g(0.1),
      sodium: mg(5),
      potassium: mg(328),
      vitamin_c: mg(7.4),
      vitamin_b6: mg(0.27),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'medium',
        label: '1 pomme de terre moyenne (150 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 150,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'quinoa-cooked',
    name: 'Quinoa cuit',
    aliases: ['Cooked quinoa', 'Quinoa'],
    category: 'grains',
    nutrients: {
      energy_kcal: kcal(120),
      protein: g(4.4),
      carbohydrates: g(21.3),
      fiber: g(2.8),
      sugars: g(0.9),
      fat: g(1.9),
      sodium: mg(7),
      iron: mg(1.5),
      magnesium: mg(64),
      phosphorus: mg(152),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (185 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 185,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'lentils-cooked',
    name: 'Lentilles cuites',
    aliases: ['Cooked lentils', 'Green lentils', 'Lentils'],
    category: 'legumes',
    nutrients: {
      energy_kcal: kcal(116),
      protein: g(9),
      carbohydrates: g(20.1),
      fiber: g(7.9),
      sugars: g(1.8),
      fat: g(0.4),
      sodium: mg(2),
      potassium: mg(369),
      iron: mg(3.3),
      vitamin_b9: mcg(181),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (198 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 198,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'chickpeas-cooked',
    name: 'Pois chiches cuits',
    aliases: ['Cooked chickpeas', 'Chickpeas', 'Garbanzo beans'],
    category: 'legumes',
    nutrients: {
      energy_kcal: kcal(164),
      protein: g(8.9),
      carbohydrates: g(27.4),
      fiber: g(7.6),
      sugars: g(4.8),
      fat: g(2.6),
      sodium: mg(7),
      iron: mg(2.9),
      magnesium: mg(48),
      vitamin_b9: mcg(172),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (164 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 164,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'banana',
    name: 'Banane',
    aliases: ['Banana', 'Fresh banana'],
    category: 'fruits',
    nutrients: {
      energy_kcal: kcal(89),
      protein: g(1.1),
      carbohydrates: g(22.8),
      fiber: g(2.6),
      sugars: g(12.2),
      fat: g(0.3),
      sodium: mg(1),
      potassium: mg(358),
      magnesium: mg(27),
      vitamin_b6: mg(0.37),
      vitamin_c: mg(8.7),
    },
    servings: [
      {
        id: 'piece',
        label: '1 banane moyenne (118 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 118,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'apple',
    name: 'Pomme',
    aliases: ['Apple', 'Fresh apple'],
    category: 'fruits',
    nutrients: {
      energy_kcal: kcal(52),
      protein: g(0.3),
      carbohydrates: g(13.8),
      fiber: g(2.4),
      sugars: g(10.4),
      fat: g(0.2),
      sodium: mg(1),
      potassium: mg(107),
      vitamin_c: mg(4.6),
    },
    servings: [
      {
        id: 'piece',
        label: '1 pomme moyenne (180 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 180,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'blueberries',
    name: 'Myrtilles',
    aliases: ['Blueberries', 'Fresh blueberries'],
    category: 'fruits',
    nutrients: {
      energy_kcal: kcal(57),
      protein: g(0.7),
      carbohydrates: g(14.5),
      fiber: g(2.4),
      sugars: g(10),
      fat: g(0.3),
      sodium: mg(1),
      potassium: mg(77),
      vitamin_c: mg(9.7),
      vitamin_k: mcg(19.3),
    },
    servings: [
      {
        id: 'cup',
        label: '1 tasse (148 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 148,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'broccoli-steamed',
    name: 'Brocoli cuit vapeur',
    aliases: ['Steamed broccoli', 'Broccoli', 'Brocolis'],
    category: 'vegetables',
    nutrients: {
      energy_kcal: kcal(35),
      protein: g(2.4),
      carbohydrates: g(7.2),
      fiber: g(3.3),
      sugars: g(1.4),
      fat: g(0.4),
      sodium: mg(41),
      potassium: mg(293),
      calcium: mg(40),
      vitamin_c: mg(64.9),
      vitamin_k: mcg(141),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 tasse (156 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 156,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'spinach-raw',
    name: 'Épinards frais',
    aliases: ['Raw spinach', 'Spinach', 'Baby spinach'],
    category: 'vegetables',
    nutrients: {
      energy_kcal: kcal(23),
      protein: g(2.9),
      carbohydrates: g(3.6),
      fiber: g(2.2),
      sugars: g(0.4),
      fat: g(0.4),
      sodium: mg(79),
      potassium: mg(558),
      calcium: mg(99),
      iron: mg(2.7),
      magnesium: mg(79),
      vitamin_a: mcg(469),
      vitamin_c: mg(28.1),
      vitamin_k: mcg(483),
    },
    servings: [
      {
        id: '100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'cup',
        label: '1 poignée (30 g)',
        unit: 'cup',
        amount: 1,
        gramWeight: 30,
      },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'avocado',
    name: 'Avocat',
    aliases: ['Avocado', 'Hass avocado'],
    category: 'fats_fruits',
    nutrients: {
      energy_kcal: kcal(160),
      protein: g(2),
      carbohydrates: g(8.5),
      fiber: g(6.7),
      sugars: g(0.7),
      fat: g(14.7),
      saturated_fat: g(2.1),
      monounsaturated_fat: g(9.8),
      polyunsaturated_fat: g(1.8),
      sodium: mg(7),
      potassium: mg(485),
      vitamin_e: mg(2.1),
      vitamin_k: mcg(21),
    },
    servings: [
      {
        id: 'half',
        label: '1/2 avocat (75 g)',
        unit: 'piece',
        amount: 0.5,
        gramWeight: 75,
        isDefault: true,
      },
      {
        id: 'piece',
        label: '1 avocat entier (150 g)',
        unit: 'piece',
        amount: 1,
        gramWeight: 150,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'olive-oil',
    name: "Huile d'olive vierge extra",
    aliases: ['Extra virgin olive oil', 'Olive oil', 'Huile dolive'],
    category: 'oils',
    nutrients: {
      energy_kcal: kcal(884),
      protein: g(0),
      carbohydrates: g(0),
      fat: g(100),
      saturated_fat: g(13.8),
      monounsaturated_fat: g(73),
      polyunsaturated_fat: g(10.5),
      vitamin_e: mg(14.4),
      vitamin_k: mcg(60.2),
    },
    servings: [
      {
        id: 'tbsp',
        label: '1 cuillère à soupe (14 g)',
        unit: 'tbsp',
        amount: 1,
        gramWeight: 14,
        isDefault: true,
      },
      {
        id: 'tsp',
        label: '1 cuillère à café (4.5 g)',
        unit: 'tsp',
        amount: 1,
        gramWeight: 4.5,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'almonds',
    name: 'Amandes nature',
    aliases: ['Raw almonds', 'Almonds', 'Amandes'],
    category: 'nuts_seeds',
    nutrients: {
      energy_kcal: kcal(579),
      protein: g(21.2),
      carbohydrates: g(21.6),
      fiber: g(12.5),
      sugars: g(4.4),
      fat: g(49.9),
      saturated_fat: g(3.8),
      monounsaturated_fat: g(31.6),
      sodium: mg(1),
      calcium: mg(269),
      magnesium: mg(270),
      vitamin_e: mg(25.6),
    },
    servings: [
      {
        id: 'handful',
        label: '1 poignée (30 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 30,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['tree_nuts'],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'peanut-butter',
    name: 'Beurre de cacahuète 100%',
    aliases: ['Natural peanut butter', 'Peanut butter', 'Beurre darachide'],
    category: 'nuts_seeds',
    nutrients: {
      energy_kcal: kcal(598),
      protein: g(25.1),
      carbohydrates: g(19.6),
      fiber: g(8),
      sugars: g(4.7),
      fat: g(50.4),
      saturated_fat: g(9.8),
      sodium: mg(17),
      potassium: mg(649),
      magnesium: mg(168),
      vitamin_e: mg(9.1),
    },
    servings: [
      {
        id: 'tbsp',
        label: '1 cuillère à soupe (16 g)',
        unit: 'tbsp',
        amount: 1,
        gramWeight: 16,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    allergens: ['peanuts'],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'dairy_free'],
  },
  {
    id: 'dark-chocolate-70',
    name: 'Chocolat noir 70%',
    aliases: ['Dark chocolate 70%', 'Dark chocolate', 'Chocolat noir'],
    category: 'snacks',
    nutrients: {
      energy_kcal: kcal(598),
      protein: g(7.8),
      carbohydrates: g(45.9),
      fiber: g(10.9),
      sugars: g(24),
      fat: g(42.6),
      saturated_fat: g(24.5),
      sodium: mg(20),
      iron: mg(11.9),
      magnesium: mg(228),
    },
    servings: [
      {
        id: 'squares',
        label: '2 carrés (20 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 20,
        isDefault: true,
      },
      { id: '100g', label: '100 g', unit: 'g', amount: 100, gramWeight: 100 },
    ],
    dietaryTags: ['vegan', 'vegetarian', 'gluten_free'],
  },
];

const EXTENDED_FR_ACCENT_NAMES: Readonly<Record<string, string>> = {
  'cooked-ham-lean': 'Jambon blanc dégraissé',
  'ground-beef-15': 'Steak haché 15% MG cuit',
  'beef-bavette-grilled': 'Bavette de bœuf grillée',
  'bacon-turkey': 'Bacon de dinde grillé',
  'shrimp-cooked': 'Crevettes roses cuites décortiquées',
  'sardines-natural': 'Sardines au naturel égouttées',
  'smoked-salmon': 'Saumon fumé',
  'mussels-cooked': 'Moules cuites décortiquées',
};

let cachedInternalCatalog: readonly CanonicalFoodItem[] | undefined;

export function getInternalFoodCatalogRef(): readonly CanonicalFoodItem[] {
  if (!cachedInternalCatalog) {
    const allSeeds: readonly InternalFoodSeed[] = [
      ...INTERNAL_FOOD_SEEDS,
      ...EXTENDED_FOOD_SEEDS.map((seed) => {
        const correctedName = EXTENDED_FR_ACCENT_NAMES[seed.id];
        return correctedName ? { ...seed, name: correctedName } : seed;
      }),
    ];
    cachedInternalCatalog = allSeeds.map((seed) => buildInternalItem(seed));
  }
  return cachedInternalCatalog;
}

export const INTERNAL_FOOD_CATALOG: readonly CanonicalFoodItem[] = new Proxy(
  [] as CanonicalFoodItem[],
  {
    get(_target, prop) {
      const real = getInternalFoodCatalogRef();
      const value = Reflect.get(real, prop, real);
      return typeof value === 'function' ? value.bind(real) : value;
    },
    has(_target, prop) {
      return Reflect.has(getInternalFoodCatalogRef(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(getInternalFoodCatalogRef());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(
        getInternalFoodCatalogRef(),
        prop,
      );
    },
  },
);

function copyFood(item: CanonicalFoodItem): CanonicalFoodItem {
  return {
    ...item,
    nutrients: Object.fromEntries(
      Object.entries(item.nutrients).map(([k, v]) => [k, { ...v }]),
    ),
    servings: item.servings.map((s) => ({ ...s })),
    aliases: item.aliases ? [...item.aliases] : undefined,
    allergens: item.allergens ? [...item.allergens] : undefined,
    dietaryTags: item.dietaryTags ? [...item.dietaryTags] : undefined,
  };
}

/** Keep the starter list lightweight for the recipe matcher and initial screen. */
export function getInternalFoodCatalog(): CanonicalFoodItem[] {
  return getInternalFoodCatalogRef().map(copyFood);
}

type SearchEntry = { index: FoodTextIndex } & (
  { starter: CanonicalFoodItem } | { code: string }
);
let searchIndex: SearchEntry[] | undefined;

// Names are already folded to plain search text. Sorting them directly also
// keeps page order independent of the phone's collation locale.
function byName(a: SearchEntry, b: SearchEntry) {
  if (a.index.name === b.index.name) return 0;
  return a.index.name < b.index.name ? -1 : 1;
}

function getSearchIndex(): SearchEntry[] {
  if (searchIndex) return searchIndex;
  const starters = getInternalFoodCatalogRef().map((starter) => ({
    starter,
    index: getCachedFoodTextIndex(starter),
  }));
  // Keep the familiar household portions for duplicate unbranded labels.
  const seen = new Set(
    starters.filter(({ index }) => !index.brand).map(({ index }) => index.name),
  );
  const additional: SearchEntry[] = [];
  for (const food of ciqualSearchEntries()) {
    const index = indexFoodText({
      ...food,
      servings: inferFrenchHouseholdServings({
        name: food.name,
        category: food.category,
        baseUnit: 'g',
      }),
    });
    if (seen.has(index.name)) continue;
    seen.add(index.name);
    additional.push({ index, code: food.code });
  }
  additional.sort(byName);
  searchIndex = [...starters, ...additional];
  return searchIndex;
}

function readEntry(entry: SearchEntry): CanonicalFoodItem {
  if ('starter' in entry) return copyFood(entry.starter);
  return buildInternalItem(ciqualSeed(entry.code)!, CIQUAL_PUBLISHED_AT);
}

export class InternalFoodProvider implements FoodProvider {
  readonly id = 'INTERNAL' as const;
  readonly supportsBarcode = true;

  async search(
    query: string,
    options?: ProviderSearchOptions,
  ): Promise<ProviderResult<CanonicalFoodItem[]>> {
    const request = buildFoodQuery(query);
    const limit = Math.max(1, options?.limit ?? 25);
    const offset = Math.max(0, options?.offset ?? 0);

    if (!request.text) {
      const catalog = getInternalFoodCatalogRef();
      return {
        provider: this.id,
        status: 'OK',
        data:
          offset + limit <= catalog.length
            ? catalog.slice(offset, offset + limit).map(copyFood)
            : getSearchIndex()
                .slice(offset, offset + limit)
                .map(readEntry),
      };
    }

    const matches: { entry: SearchEntry; score: number }[] = [];
    for (const entry of getSearchIndex()) {
      const score = foodMatchScore(entry.index, request);
      if (score > 0) {
        matches.push({
          entry,
          score: score + ('starter' in entry ? STARTER_BONUS : 0),
        });
      }
    }
    matches.sort((a, b) => b.score - a.score || byName(a.entry, b.entry));

    return {
      provider: this.id,
      status: 'OK',
      data: matches
        .slice(offset, offset + limit)
        .map(({ entry }) => readEntry(entry)),
    };
  }

  async lookupBarcode(
    barcode: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const trimmed = barcode.trim();
    if (!trimmed) {
      return { provider: this.id, status: 'OK', data: null };
    }
    let normalized = trimmed.replace(/[\s-]+/g, '');
    try {
      normalized = normalizeBarcode(trimmed);
    } catch {
      // Allow direct raw string match when called with unvalidated digits.
    }
    const found = getInternalFoodCatalogRef().find(
      (item) => item.barcode === normalized,
    );
    return {
      provider: this.id,
      status: 'OK',
      data: found ? copyFood(found) : null,
    };
  }

  async getById(
    externalId: string,
    _options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const code = /^(?:internal:)?ciqual-(\d+)$/.exec(externalId)?.[1];
    if (code) {
      const seed = ciqualSeed(code);
      return {
        provider: this.id,
        status: 'OK',
        data: seed ? buildInternalItem(seed, CIQUAL_PUBLISHED_AT) : null,
      };
    }
    const found = getInternalFoodCatalogRef().find(
      (item) => item.externalId === externalId || item.id === externalId,
    );
    return {
      provider: this.id,
      status: 'OK',
      data: found ? copyFood(found) : null,
    };
  }
}
