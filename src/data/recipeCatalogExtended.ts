import type { NutrientValues } from '../types/nutrition';
import type {
  GroceryCategory,
  GroceryUnit,
  MealPlanBudgetLevel,
} from '../types/planningPhotos';

export type ExtendedDietaryTag =
  | 'high_protein'
  | 'vegetarian'
  | 'vegan'
  | 'gluten_free'
  | 'dairy_free'
  | 'balanced';

export type ExtendedAllergen =
  | 'gluten'
  | 'dairy'
  | 'eggs'
  | 'fish'
  | 'shellfish'
  | 'soy'
  | 'tree_nuts'
  | 'peanuts'
  | 'sesame';

export interface ExtendedIngredientSpec {
  name: string;
  nameFr?: string;
  normalizedName: string;
  quantity: number;
  unit: GroceryUnit;
  category: GroceryCategory;
  gramWeight?: number;
  macros: Pick<
    NutrientValues,
    'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fiberG'
  >;
}

export interface ExtendedRecipeSpec {
  id: string;
  titleFr: string;
  titleEn: string;
  descriptionFr: string;
  descriptionEn: string;
  prepMinutes: number;
  cookMinutes: number;
  totalServings: number;
  budgetLevel: MealPlanBudgetLevel;
  dietaryTags: readonly ExtendedDietaryTag[];
  allergens: readonly ExtendedAllergen[];
  mealSlots: readonly ('BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACKS')[];
  ingredients: readonly ExtendedIngredientSpec[];
  instructionsFr: readonly string[];
  instructionsEn: readonly string[];
}

export interface CanonicalIngredientEntry {
  canonicalKey: string;
  nameEn: string;
  nameFr: string;
  aliases: readonly string[];
}

const LOOKUP_INVARIANT_WORDS = new Set<string>([
  'ananas',
  'asparagus',
  'chia',
  'cocoa',
  'couscous',
  'feta',
  'frais',
  'houmous',
  'hummus',
  'jus',
  'mais',
  'milk',
  'noix',
  'oats',
  'pasta',
  'pois',
  'quinoa',
  'radis',
  'rice',
  'riz',
  'tofu',
  'tuna',
]);

function singularizeLookupWord(word: string): string {
  if (word.length <= 3 || LOOKUP_INVARIANT_WORDS.has(word)) {
    return word;
  }
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith('eaux') && word.length > 4) {
    return word.slice(0, -1);
  }
  if (word.endsWith('oes') && word.length > 4) {
    return word.slice(0, -2);
  }
  if (
    (word.endsWith('ches') ||
      word.endsWith('shes') ||
      word.endsWith('xes') ||
      word.endsWith('zes')) &&
    word.length > 4
  ) {
    return word.slice(0, -2);
  }
  if (
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    !word.endsWith('us') &&
    !word.endsWith('is')
  ) {
    return word.slice(0, -1);
  }
  return word;
}

export function normalizeIngredientLookupKey(raw: string): string {
  const folded = raw
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!folded) return '';
  return folded
    .split(/\s+/)
    .map((word) => singularizeLookupWord(word))
    .join(' ');
}

/**
 * Canonical bilingual EN↔FR ingredient lexicon covering 100% of the 64 curated
 * GymTrack recipes plus common supermarket/pantry synonyms so French grocery
 * lists stay 100% localized and FR pantry stock subtracts accurately (P1-10).
 */
export const CANONICAL_INGREDIENT_LEXICON: readonly CanonicalIngredientEntry[] =
  [
    {
      canonicalKey: 'almond butter',
      nameEn: 'Almond butter',
      nameFr: 'Purée d’amandes',
      aliases: [
        'Almond butter',
        'Purée d’amandes',
        'Puree d amandes',
        'Puree d amande',
        'Beurre d amande',
        'Beurre d amandes',
      ],
    },
    {
      canonicalKey: 'apple',
      nameEn: 'Apple',
      nameFr: 'Pomme',
      aliases: ['Apple', 'Apples', 'Pomme', 'Pommes'],
    },
    {
      canonicalKey: 'arugula',
      nameEn: 'Arugula',
      nameFr: 'Roquette',
      aliases: ['Arugula', 'Rocket', 'Roquette'],
    },
    {
      canonicalKey: 'salmon',
      nameEn: 'Atlantic salmon',
      nameFr: 'Filet de saumon',
      aliases: [
        'Atlantic salmon',
        'Atlantic salmon fillet',
        'Salmon',
        'Salmon fillet',
        'Saumon',
        'Saumon atlantique',
        'Filet de saumon',
        'Pave de saumon',
      ],
    },
    {
      canonicalKey: 'avocado',
      nameEn: 'Avocado',
      nameFr: 'Avocat',
      aliases: [
        'Avocado',
        'Avocados',
        'Ripe avocado',
        'Avocat',
        'Avocats',
        'Avocat mur',
      ],
    },
    {
      canonicalKey: 'potato',
      nameEn: 'Potato',
      nameFr: 'Pommes de terre',
      aliases: [
        'Baby potatoes',
        'Boiled potato',
        'Potato',
        'Potatoes',
        'Pomme de terre',
        'Pommes de terre',
        'Pommes de terre grenaille',
      ],
    },
    {
      canonicalKey: 'spinach',
      nameEn: 'Fresh baby spinach',
      nameFr: 'Épinards frais',
      aliases: [
        'Baby spinach',
        'Fresh baby spinach',
        'Spinach',
        'Epinard',
        'Epinards',
        'Epinards frais',
        'Jeunes pousses d epinards',
        'Jeunes pousses d epinard',
      ],
    },
    {
      canonicalKey: 'sweet potato',
      nameEn: 'Sweet potato',
      nameFr: 'Patate douce',
      aliases: [
        'Sweet potato',
        'Baked sweet potato',
        'Patate douce',
        'Patates douces',
      ],
    },
    {
      canonicalKey: 'banana',
      nameEn: 'Banana',
      nameFr: 'Banane',
      aliases: ['Banana', 'Bananas', 'Banane', 'Bananes'],
    },
    {
      canonicalKey: 'basil pesto',
      nameEn: 'Basil pesto',
      nameFr: 'Pesto au basilic',
      aliases: ['Basil pesto', 'Pesto', 'Pesto basilic', 'Pesto au basilic'],
    },
    {
      canonicalKey: 'bell pepper',
      nameEn: 'Bell peppers',
      nameFr: 'Poivron rouge',
      aliases: [
        'Bell peppers',
        'Bell pepper',
        'Red bell pepper',
        'Poivron',
        'Poivrons',
        'Poivron rouge',
      ],
    },
    {
      canonicalKey: 'blueberry',
      nameEn: 'Fresh blueberries',
      nameFr: 'Myrtilles fraîches',
      aliases: [
        'Blueberries',
        'Fresh blueberries',
        'Blueberry',
        'Myrtille',
        'Myrtilles',
        'Myrtilles fraiches',
      ],
    },
    {
      canonicalKey: 'broccoli',
      nameEn: 'Broccoli florets',
      nameFr: 'Brocoli',
      aliases: [
        'Broccoli florets',
        'Steamed broccoli',
        'Broccoli',
        'Brocoli',
        'Brocolis',
        'Fleurettes de brocoli',
        'Brocoli vapeur',
      ],
    },
    {
      canonicalKey: 'rice cake',
      nameEn: 'Brown rice cakes',
      nameFr: 'Galettes de riz complet',
      aliases: [
        'Brown rice cakes',
        'Puffed rice cakes',
        'Rice cakes',
        'Galette de riz',
        'Galettes de riz',
        'Galettes de riz complet',
        'Galettes de riz souffle',
      ],
    },
    {
      canonicalKey: 'buckwheat flakes',
      nameEn: 'Buckwheat flakes',
      nameFr: 'Flocons de sarrasin',
      aliases: [
        'Buckwheat flakes',
        'Flocon de sarrasin',
        'Flocons de sarrasin',
      ],
    },
    {
      canonicalKey: 'buckwheat flour',
      nameEn: 'Buckwheat flour',
      nameFr: 'Farine de sarrasin',
      aliases: ['Buckwheat flour', 'Farine de sarrasin'],
    },
    {
      canonicalKey: 'buckwheat groats',
      nameEn: 'Toasted buckwheat groats',
      nameFr: 'Graines de sarrasin grillées',
      aliases: [
        'Toasted buckwheat groats',
        'Buckwheat groats',
        'Sarrasin grille',
        'Graines de sarrasin grillees',
        'Kasha',
      ],
    },
    {
      canonicalKey: 'mushroom',
      nameEn: 'Button mushrooms',
      nameFr: 'Champignons de Paris',
      aliases: [
        'Button mushrooms',
        'Mushrooms',
        'Mushroom',
        'Champignon',
        'Champignons',
        'Champignons de Paris',
      ],
    },
    {
      canonicalKey: 'canned tuna',
      nameEn: 'Canned tuna in water',
      nameFr: 'Thon au naturel',
      aliases: [
        'Canned tuna in water',
        'Canned tuna in water (drained)',
        'Canned tuna',
        'Tuna',
        'Thon',
        'Thon au naturel',
        'Thon en boite',
        'Thon nature',
      ],
    },
    {
      canonicalKey: 'carrot',
      nameEn: 'Carrots',
      nameFr: 'Carottes',
      aliases: [
        'Carrots',
        'Carrot',
        'Fresh carrot',
        'Carotte',
        'Carottes',
        'Carotte fraiche',
      ],
    },
    {
      canonicalKey: 'cherry tomato',
      nameEn: 'Cherry tomatoes',
      nameFr: 'Tomates cerises',
      aliases: [
        'Cherry tomatoes',
        'Cherry tomato',
        'Tomate cerise',
        'Tomates cerises',
      ],
    },
    {
      canonicalKey: 'chia seeds',
      nameEn: 'Chia seeds',
      nameFr: 'Graines de chia',
      aliases: ['Chia seeds', 'Chia', 'Graine de chia', 'Graines de chia'],
    },
    {
      canonicalKey: 'chicken breast',
      nameEn: 'Chicken breast',
      nameFr: 'Blanc de poulet',
      aliases: [
        'Chicken breast',
        'Chicken breasts',
        'Grilled chicken breast',
        'Blanc de poulet',
        'Blancs de poulet',
        'Filet de poulet',
        'Filets de poulet',
        'Escalope de poulet',
        'Blanc de poulet grille',
        'Poulet',
      ],
    },
    {
      canonicalKey: 'hummus',
      nameEn: 'Classic hummus',
      nameFr: 'Houmous',
      aliases: [
        'Classic chickpea hummus',
        'Classic hummus',
        'Hummus',
        'Houmous',
        'Houmous classique',
        'Houmous de pois chiches',
      ],
    },
    {
      canonicalKey: 'coconut oil',
      nameEn: 'Coconut oil',
      nameFr: 'Huile de coco',
      aliases: ['Coconut oil', 'Huile de coco'],
    },
    {
      canonicalKey: 'cod fillet',
      nameEn: 'Cod fillet',
      nameFr: 'Filet de cabillaud',
      aliases: [
        'Cod fillet',
        'Cod',
        'Cabillaud',
        'Filet de cabillaud',
        'Dos de cabillaud',
      ],
    },
    {
      canonicalKey: 'beetroot',
      nameEn: 'Cooked beetroot',
      nameFr: 'Betterave cuite',
      aliases: ['Cooked beetroot', 'Beetroot', 'Betterave', 'Betterave cuite'],
    },
    {
      canonicalKey: 'black beans',
      nameEn: 'Cooked black beans',
      nameFr: 'Haricots noirs cuits',
      aliases: [
        'Cooked black beans',
        'Black beans',
        'Haricot noir',
        'Haricots noirs',
        'Haricots noirs cuits',
      ],
    },
    {
      canonicalKey: 'brown rice',
      nameEn: 'Brown rice',
      nameFr: 'Riz complet',
      aliases: [
        'Cooked brown rice',
        'Dry brown rice',
        'Brown rice',
        'Riz complet',
        'Riz complet cuit',
        'Riz complet cru',
      ],
    },
    {
      canonicalKey: 'bulgur',
      nameEn: 'Cooked bulgur',
      nameFr: 'Boulgour',
      aliases: ['Cooked bulgur', 'Bulgur', 'Boulgour', 'Boulgour cuit'],
    },
    {
      canonicalKey: 'chickpeas',
      nameEn: 'Cooked chickpeas',
      nameFr: 'Pois chiches',
      aliases: [
        'Cooked chickpeas',
        'Chickpeas',
        'Pois chiche',
        'Pois chiches',
        'Pois chiches cuits',
      ],
    },
    {
      canonicalKey: 'green lentils',
      nameEn: 'Green lentils',
      nameFr: 'Lentilles vertes',
      aliases: [
        'Cooked green lentils',
        'Dry green lentils',
        'Green lentils',
        'Lentille verte',
        'Lentilles vertes',
        'Lentilles vertes cuites',
      ],
    },
    {
      canonicalKey: 'leek',
      nameEn: 'Cooked leek',
      nameFr: 'Poireau',
      aliases: ['Cooked leek', 'Leek', 'Leeks', 'Poireau', 'Poireaux'],
    },
    {
      canonicalKey: 'mussels',
      nameEn: 'Cooked mussels',
      nameFr: 'Moules',
      aliases: [
        'Cooked mussels',
        'Mussels',
        'Moule',
        'Moules',
        'Moules cuites',
      ],
    },
    {
      canonicalKey: 'polenta',
      nameEn: 'Cooked polenta',
      nameFr: 'Polenta',
      aliases: ['Cooked polenta', 'Polenta', 'Polenta cuite'],
    },
    {
      canonicalKey: 'quinoa',
      nameEn: 'Quinoa',
      nameFr: 'Quinoa',
      aliases: [
        'Cooked quinoa',
        'Dry quinoa',
        'Quinoa',
        'Quinoa cuit',
        'Quinoa cru',
      ],
    },
    {
      canonicalKey: 'red lentils',
      nameEn: 'Red lentils',
      nameFr: 'Lentilles corail',
      aliases: [
        'Cooked red lentils',
        'Dry red lentils',
        'Red lentils',
        'Lentille corail',
        'Lentilles corail',
        'Lentilles corail cuites',
      ],
    },
    {
      canonicalKey: 'shrimp',
      nameEn: 'Peeled shrimp',
      nameFr: 'Crevettes décortiquées',
      aliases: [
        'Cooked shrimp',
        'Peeled shrimp',
        'Shrimp',
        'Crevette',
        'Crevettes',
        'Crevettes decortiquees',
        'Crevettes cuites',
      ],
    },
    {
      canonicalKey: 'white rice',
      nameEn: 'Cooked white rice',
      nameFr: 'Riz blanc',
      aliases: [
        'Cooked white rice',
        'White rice',
        'Riz blanc',
        'Riz blanc cuit',
        'Riz',
      ],
    },
    {
      canonicalKey: 'basmati rice',
      nameEn: 'Basmati rice',
      nameFr: 'Riz basmati',
      aliases: [
        'Dry basmati rice',
        'Basmati rice',
        'Riz basmati',
        'Riz basmati cru',
        'Riz basmati cuit',
      ],
    },
    {
      canonicalKey: 'cottage cheese',
      nameEn: 'Cottage cheese',
      nameFr: 'Cottage cheese',
      aliases: [
        'Cottage cheese',
        'Low-fat cottage cheese',
        'Cottage cheese allege',
        'Fromage cottage',
      ],
    },
    {
      canonicalKey: 'crushed tomatoes',
      nameEn: 'Crushed tomatoes',
      nameFr: 'Tomates concassées',
      aliases: [
        'Crushed tomatoes',
        'Tomate concassee',
        'Tomates concassees',
        'Pulpe de tomate',
      ],
    },
    {
      canonicalKey: 'cucumber',
      nameEn: 'Cucumber',
      nameFr: 'Concombre',
      aliases: ['Cucumber', 'Cucumbers', 'Concombre', 'Concombres'],
    },
    {
      canonicalKey: 'dark chocolate',
      nameEn: 'Dark chocolate 70%',
      nameFr: 'Chocolat noir 70 %',
      aliases: [
        'Dark chocolate 70%',
        'Dark chocolate',
        'Chocolat noir',
        'Chocolat noir 70',
      ],
    },
    {
      canonicalKey: 'soba noodles',
      nameEn: 'Dry soba noodles',
      nameFr: 'Nouilles soba',
      aliases: [
        'Dry soba noodles',
        'Soba noodles',
        'Nouille soba',
        'Nouilles soba',
        'Soba',
      ],
    },
    {
      canonicalKey: 'edamame',
      nameEn: 'Shelled edamame',
      nameFr: 'Edamame',
      aliases: [
        'Edamame cooked',
        'Shelled edamame',
        'Edamame',
        'Edamames',
        'Feves edamame',
      ],
    },
    {
      canonicalKey: 'egg white',
      nameEn: 'Egg whites',
      nameFr: 'Blancs d’œufs',
      aliases: [
        'Egg whites',
        'Liquid egg whites',
        'Blanc d oeuf',
        'Blancs d oeufs',
        'Blancs d oeuf liquides',
      ],
    },
    {
      canonicalKey: 'eggplant',
      nameEn: 'Eggplant cooked',
      nameFr: 'Aubergine',
      aliases: ['Eggplant cooked', 'Eggplant', 'Aubergine', 'Aubergines'],
    },
    {
      canonicalKey: 'lean beef',
      nameEn: 'Extra-lean beef (5% fat)',
      nameFr: 'Bœuf haché 5 % MG',
      aliases: [
        'Extra-lean beef (5% fat)',
        'Lean ground beef 5%',
        'Ground beef',
        'Boeuf hache',
        'Boeuf hache 5',
        'Boeuf hache 5 mg',
        'Steak hache 5',
        'Viande hachee 5',
      ],
    },
    {
      canonicalKey: 'olive oil',
      nameEn: 'Extra-virgin olive oil',
      nameFr: 'Huile d’olive',
      aliases: [
        'Extra-virgin olive oil',
        'Olive oil',
        'Huile d olive',
        'Huile d olive vierge extra',
      ],
    },
    {
      canonicalKey: 'firm tofu',
      nameEn: 'Firm tofu',
      nameFr: 'Tofu ferme',
      aliases: ['Firm tofu', 'Tofu', 'Tofu ferme', 'Tofu nature'],
    },
    {
      canonicalKey: 'flank steak',
      nameEn: 'Flank steak grilled',
      nameFr: 'Bavette de bœuf',
      aliases: [
        'Flank steak grilled',
        'Flank steak',
        'Bavette',
        'Bavette de boeuf',
        'Steak de boeuf',
      ],
    },
    {
      canonicalKey: 'honey',
      nameEn: 'Honey',
      nameFr: 'Miel',
      aliases: ['Flower honey', 'Honey', 'Miel', 'Miel de fleurs'],
    },
    {
      canonicalKey: 'mango',
      nameEn: 'Fresh mango',
      nameFr: 'Mangue',
      aliases: ['Fresh mango', 'Mango', 'Mangue', 'Mangue fraiche'],
    },
    {
      canonicalKey: 'mozzarella',
      nameEn: 'Fresh mozzarella',
      nameFr: 'Mozzarella fraîche',
      aliases: ['Fresh mozzarella', 'Mozzarella', 'Mozzarella fraiche'],
    },
    {
      canonicalKey: 'pear',
      nameEn: 'Fresh pear',
      nameFr: 'Poire',
      aliases: ['Fresh pear', 'Pear', 'Poire', 'Poires'],
    },
    {
      canonicalKey: 'pineapple',
      nameEn: 'Fresh pineapple',
      nameFr: 'Ananas frais',
      aliases: ['Fresh pineapple', 'Pineapple', 'Ananas', 'Ananas frais'],
    },
    {
      canonicalKey: 'raspberry',
      nameEn: 'Raspberries',
      nameFr: 'Framboises',
      aliases: [
        'Fresh raspberries',
        'Raspberries',
        'Raspberry',
        'Framboise',
        'Framboises',
        'Framboises fraiches',
      ],
    },
    {
      canonicalKey: 'strawberry',
      nameEn: 'Fresh strawberries',
      nameFr: 'Fraises',
      aliases: [
        'Fresh strawberries',
        'Strawberries',
        'Strawberry',
        'Fraise',
        'Fraises',
        'Fraises fraiches',
      ],
    },
    {
      canonicalKey: 'tomato',
      nameEn: 'Tomatoes',
      nameFr: 'Tomates',
      aliases: ['Fresh tomato', 'Tomatoes', 'Tomato', 'Tomate', 'Tomates'],
    },
    {
      canonicalKey: 'fromage blanc',
      nameEn: 'Fromage blanc 0%',
      nameFr: 'Fromage blanc 0 %',
      aliases: ['Fromage blanc 0%', 'Fromage blanc', 'Fromage blanc 0'],
    },
    {
      canonicalKey: 'emmental',
      nameEn: 'Grated Emmental',
      nameFr: 'Emmental râpé',
      aliases: ['Grated Emmental', 'Emmental', 'Emmental rape', 'Fromage rape'],
    },
    {
      canonicalKey: 'feta',
      nameEn: 'Greek feta cheese',
      nameFr: 'Feta',
      aliases: ['Greek feta cheese', 'Feta', 'Feta cheese', 'Fromage feta'],
    },
    {
      canonicalKey: 'asparagus',
      nameEn: 'Green asparagus',
      nameFr: 'Asperges vertes',
      aliases: [
        'Green asparagus',
        'Asparagus',
        'Asperge',
        'Asperges',
        'Asperges vertes',
      ],
    },
    {
      canonicalKey: 'green beans',
      nameEn: 'Green beans',
      nameFr: 'Haricots verts',
      aliases: [
        'Green beans',
        'Green beans cooked',
        'Haricot vert',
        'Haricots verts',
        'Haricots verts cuits',
      ],
    },
    {
      canonicalKey: 'green olives',
      nameEn: 'Green olives',
      nameFr: 'Olives vertes',
      aliases: ['Green olives', 'Olives', 'Olive verte', 'Olives vertes'],
    },
    {
      canonicalKey: 'hazelnuts',
      nameEn: 'Hazelnuts',
      nameFr: 'Noisettes',
      aliases: ['Hazelnuts', 'Hazelnut', 'Noisette', 'Noisettes'],
    },
    {
      canonicalKey: 'cooked ham',
      nameEn: 'Lean cooked ham',
      nameFr: 'Jambon blanc dégraissé',
      aliases: [
        'Lean cooked ham',
        'Cooked ham',
        'Ham',
        'Jambon',
        'Jambon blanc',
        'Jambon blanc degraisse',
        'Jambon cuit',
      ],
    },
    {
      canonicalKey: 'ground turkey',
      nameEn: 'Lean ground turkey',
      nameFr: 'Dinde hachée maigre',
      aliases: [
        'Lean ground turkey',
        'Ground turkey',
        'Dinde hachee',
        'Dinde hachee maigre',
      ],
    },
    {
      canonicalKey: 'coconut milk',
      nameEn: 'Light coconut milk',
      nameFr: 'Lait de coco léger',
      aliases: [
        'Light coconut milk',
        'Coconut milk',
        'Lait de coco',
        'Lait de coco leger',
      ],
    },
    {
      canonicalKey: 'light cream',
      nameEn: 'Light cream 15%',
      nameFr: 'Crème liquide légère 15 %',
      aliases: [
        'Light cream 15%',
        'Light cream',
        'Creme liquide',
        'Creme legere',
        'Creme liquide legere 15',
        'Creme fraiche legere',
      ],
    },
    {
      canonicalKey: 'dates',
      nameEn: 'Medjool dates',
      nameFr: 'Dattes Medjool',
      aliases: ['Medjool dates', 'Dates', 'Datte', 'Dattes', 'Dattes Medjool'],
    },
    {
      canonicalKey: 'peanut butter',
      nameEn: 'Natural peanut butter',
      nameFr: 'Beurre de cacahuète',
      aliases: [
        'Natural peanut butter',
        'Peanut butter',
        'Beurre de cacahuete',
        'Beurre de cacahuetes',
        'Puree de cacahuete',
      ],
    },
    {
      canonicalKey: 'pea protein',
      nameEn: 'Pea protein isolate',
      nameFr: 'Protéine de pois',
      aliases: [
        'Pea protein isolate',
        'Pea protein',
        'Proteine de pois',
        'Isolat de proteine de pois',
      ],
    },
    {
      canonicalKey: 'greek yogurt',
      nameEn: 'Plain Greek yogurt 0%',
      nameFr: 'Yaourt grec 0 %',
      aliases: [
        'Plain Greek yogurt 0%',
        'Greek yogurt',
        'Yaourt grec',
        'Yaourt grec 0',
      ],
    },
    {
      canonicalKey: 'corn cakes',
      nameEn: 'Plain corn cakes',
      nameFr: 'Galettes de maïs',
      aliases: [
        'Plain corn cakes',
        'Corn cakes',
        'Galette de mais',
        'Galettes de mais',
      ],
    },
    {
      canonicalKey: 'seitan',
      nameEn: 'Plain seitan',
      nameFr: 'Seitan nature',
      aliases: ['Plain seitan', 'Seitan', 'Seitan nature'],
    },
    {
      canonicalKey: 'skyr',
      nameEn: 'Plain skyr',
      nameFr: 'Skyr nature',
      aliases: ['Plain skyr', 'Skyr', 'Skyr nature'],
    },
    {
      canonicalKey: 'tempeh',
      nameEn: 'Plain tempeh',
      nameFr: 'Tempeh nature',
      aliases: ['Plain tempeh', 'Tempeh', 'Tempeh nature'],
    },
    {
      canonicalKey: 'pork tenderloin',
      nameEn: 'Pork tenderloin cooked',
      nameFr: 'Filet mignon de porc',
      aliases: [
        'Pork tenderloin cooked',
        'Pork tenderloin',
        'Filet mignon de porc',
        'Filet mignon',
      ],
    },
    {
      canonicalKey: 'gnocchi',
      nameEn: 'Potato gnocchi',
      nameFr: 'Gnocchis de pomme de terre',
      aliases: [
        'Potato gnocchi',
        'Gnocchi',
        'Gnocchis',
        'Gnocchis de pomme de terre',
      ],
    },
    {
      canonicalKey: 'pumpkin seeds',
      nameEn: 'Pumpkin seeds',
      nameFr: 'Graines de courge',
      aliases: ['Pumpkin seeds', 'Graine de courge', 'Graines de courge'],
    },
    {
      canonicalKey: 'trout',
      nameEn: 'Rainbow trout',
      nameFr: 'Truite arc-en-ciel',
      aliases: [
        'Rainbow trout',
        'Trout',
        'Truite',
        'Truite arc en ciel',
        'Filet de truite',
      ],
    },
    {
      canonicalKey: 'rapeseed oil',
      nameEn: 'Rapeseed oil',
      nameFr: 'Huile de colza',
      aliases: ['Rapeseed oil', 'Canola oil', 'Huile de colza'],
    },
    {
      canonicalKey: 'almonds',
      nameEn: 'Raw almonds',
      nameFr: 'Amandes nature',
      aliases: [
        'Raw almonds',
        'Almonds',
        'Amande',
        'Amandes',
        'Amandes nature',
      ],
    },
    {
      canonicalKey: 'rolled oats',
      nameEn: 'Rolled oats',
      nameFr: 'Flocons d’avoine',
      aliases: [
        'Rolled oats',
        'Oats',
        'Flocons d avoine',
        'Flocon d avoine',
        'Flocons d’avoine',
        'Avoine',
      ],
    },
    {
      canonicalKey: 'sea bream',
      nameEn: 'Sea bream cooked',
      nameFr: 'Filet de dorade',
      aliases: [
        'Sea bream cooked',
        'Sea bream',
        'Dorade',
        'Daurade',
        'Filet de dorade',
      ],
    },
    {
      canonicalKey: 'semi skimmed milk',
      nameEn: 'Semi-skimmed milk',
      nameFr: 'Lait demi-écrémé',
      aliases: [
        'Semi-skimmed milk',
        'Semi skimmed milk',
        'Lait demi ecreme',
        'Lait demi-écrémé',
        'Lait 1 2 ecreme',
      ],
    },
    {
      canonicalKey: 'whole milk',
      nameEn: 'Whole milk',
      nameFr: 'Lait entier',
      aliases: ['Whole milk', 'Lait entier'],
    },
    {
      canonicalKey: 'oat milk',
      nameEn: 'Oat milk',
      nameFr: 'Boisson avoine',
      aliases: ['Oat milk', 'Lait d avoine', 'Boisson avoine'],
    },
    {
      canonicalKey: 'turkey breast',
      nameEn: 'Turkey breast cooked',
      nameFr: 'Blanc de dinde',
      aliases: [
        'Sliced turkey breast',
        'Turkey breast cooked',
        'Turkey breast',
        'Blanc de dinde',
        'Escalope de dinde',
        'Filet de dinde',
        'Dinde',
      ],
    },
    {
      canonicalKey: 'smoked salmon',
      nameEn: 'Smoked salmon',
      nameFr: 'Saumon fumé',
      aliases: ['Smoked salmon', 'Saumon fume'],
    },
    {
      canonicalKey: 'sweet corn',
      nameEn: 'Sweet corn',
      nameFr: 'Maïs doux',
      aliases: ['Sweet corn', 'Sweet corn kernels', 'Mais', 'Mais doux'],
    },
    {
      canonicalKey: 'tahini',
      nameEn: 'Tahini',
      nameFr: 'Tahini (purée de sésame)',
      aliases: ['Tahini', 'Tahin', 'Puree de sesame', 'Tahini puree de sesame'],
    },
    {
      canonicalKey: 'sesame oil',
      nameEn: 'Toasted sesame oil',
      nameFr: 'Huile de sésame grillé',
      aliases: [
        'Toasted sesame oil',
        'Sesame oil',
        'Huile de sesame',
        'Huile de sesame grille',
      ],
    },
    {
      canonicalKey: 'almond milk',
      nameEn: 'Unsweetened almond drink',
      nameFr: 'Boisson amande sans sucre',
      aliases: [
        'Unsweetened almond drink',
        'Almond milk',
        'Almond drink',
        'Lait d amande',
        'Boisson amande',
        'Boisson amande sans sucre',
      ],
    },
    {
      canonicalKey: 'cocoa powder',
      nameEn: 'Unsweetened cocoa powder',
      nameFr: 'Cacao en poudre non sucré',
      aliases: [
        'Unsweetened cocoa powder',
        'Cocoa powder',
        'Cacao',
        'Cacao en poudre',
        'Cacao en poudre non sucre',
      ],
    },
    {
      canonicalKey: 'whey protein',
      nameEn: 'Vanilla whey protein',
      nameFr: 'Protéine whey vanille',
      aliases: [
        'Vanilla whey protein',
        'Vanilla whey protein powder',
        'Whey protein isolate',
        'Whey protein',
        'Whey',
        'Whey vanille',
        'Proteine whey',
        'Proteine whey vanille',
        'Isolat de whey',
      ],
    },
    {
      canonicalKey: 'veal cutlet',
      nameEn: 'Veal cutlet',
      nameFr: 'Escalope de veau',
      aliases: ['Veal cutlet', 'Veal', 'Escalope de veau', 'Veau'],
    },
    {
      canonicalKey: 'walnuts',
      nameEn: 'Walnuts',
      nameFr: 'Cerneaux de noix',
      aliases: ['Walnuts', 'Walnut', 'Noix', 'Cerneaux de noix'],
    },
    {
      canonicalKey: 'egg',
      nameEn: 'Whole eggs',
      nameFr: 'Œufs entiers',
      aliases: [
        'Whole egg',
        'Whole eggs',
        'Egg',
        'Eggs',
        'Oeuf',
        'Oeufs',
        'Oeuf entier',
        'Oeufs entiers',
      ],
    },
    {
      canonicalKey: 'whole wheat bread',
      nameEn: 'Whole wheat bread',
      nameFr: 'Pain complet',
      aliases: ['Whole wheat bread', 'Whole-wheat bread', 'Pain complet'],
    },
    {
      canonicalKey: 'whole wheat pasta',
      nameEn: 'Whole-wheat pasta',
      nameFr: 'Pâtes complètes',
      aliases: [
        'Whole wheat pasta cooked',
        'Whole-wheat pasta (dry)',
        'Whole-wheat pasta',
        'Whole wheat pasta',
        'Pate complete',
        'Pates completes',
        'Pates completes cuites',
      ],
    },
    {
      canonicalKey: 'whole wheat tortilla',
      nameEn: 'Whole wheat tortilla',
      nameFr: 'Tortilla complète',
      aliases: [
        'Whole wheat tortilla',
        'Whole-wheat tortilla',
        'Tortilla',
        'Tortilla complete',
        'Wrap complet',
      ],
    },
    {
      canonicalKey: 'onion',
      nameEn: 'Yellow onion',
      nameFr: 'Oignon jaune',
      aliases: [
        'Yellow onion',
        'Onion',
        'Onions',
        'Oignon',
        'Oignons',
        'Oignon jaune',
      ],
    },
    {
      canonicalKey: 'zucchini',
      nameEn: 'Zucchini',
      nameFr: 'Courgette',
      aliases: [
        'Zucchini',
        'Zucchini cooked',
        'Courgette',
        'Courgettes',
        'Courgette cuite',
      ],
    },
  ];

const EXACT_FR_BY_LOOKUP = new Map<string, string>();
const CANONICAL_KEY_BY_LOOKUP = new Map<string, string>();

for (const entry of CANONICAL_INGREDIENT_LEXICON) {
  const canonicalLookup = normalizeIngredientLookupKey(entry.canonicalKey);
  if (canonicalLookup) {
    EXACT_FR_BY_LOOKUP.set(canonicalLookup, entry.nameFr);
    CANONICAL_KEY_BY_LOOKUP.set(canonicalLookup, entry.canonicalKey);
  }
  const frLookup = normalizeIngredientLookupKey(entry.nameFr);
  if (frLookup) {
    EXACT_FR_BY_LOOKUP.set(frLookup, entry.nameFr);
    CANONICAL_KEY_BY_LOOKUP.set(frLookup, entry.canonicalKey);
  }
  const enLookup = normalizeIngredientLookupKey(entry.nameEn);
  if (enLookup) {
    EXACT_FR_BY_LOOKUP.set(enLookup, entry.nameFr);
    CANONICAL_KEY_BY_LOOKUP.set(enLookup, entry.canonicalKey);
  }
  for (const alias of entry.aliases) {
    const aliasLookup = normalizeIngredientLookupKey(alias);
    if (aliasLookup) {
      if (!EXACT_FR_BY_LOOKUP.has(aliasLookup)) {
        EXACT_FR_BY_LOOKUP.set(aliasLookup, entry.nameFr);
      }
      CANONICAL_KEY_BY_LOOKUP.set(aliasLookup, entry.canonicalKey);
    }
  }
}

export function hasCanonicalIngredientTranslation(rawName: string): boolean {
  const lookup = normalizeIngredientLookupKey(rawName);
  return lookup.length > 0 && EXACT_FR_BY_LOOKUP.has(lookup);
}

/**
 * Return the canonical French display name for a curated ingredient (or the
 * original trimmed string when unknown or already custom).
 */
export function getIngredientFrName(rawName: string): string {
  const lookup = normalizeIngredientLookupKey(rawName);
  if (!lookup) return rawName.trim();
  return EXACT_FR_BY_LOOKUP.get(lookup) ?? rawName.trim();
}

/**
 * Localize an ingredient display name for `'fr'` or `'en'`.
 */
export function localizeIngredientName(
  rawName: string,
  locale: 'fr' | 'en',
): string {
  if (locale === 'fr') {
    return getIngredientFrName(rawName);
  }
  return rawName.trim();
}

/**
 * Resolve a bilingual canonical matching key so EN & FR equivalents
 * (e.g. `Rolled oats` ↔ `Flocons d'avoine`, `Chicken breast` ↔ `Blanc de poulet`)
 * share one identity during grocery aggregation, manual-item merging, and
 * pantry stock subtraction/scoring.
 */
export function getCanonicalIngredientKey(rawName: string): string {
  const lookup = normalizeIngredientLookupKey(rawName);
  if (!lookup) return rawName.trim().toLowerCase();
  return CANONICAL_KEY_BY_LOOKUP.get(lookup) ?? lookup;
}

function ing(
  name: string,
  quantity: number,
  unit: GroceryUnit,
  category: GroceryCategory,
  gramWeight: number,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  fiberG: number,
): ExtendedIngredientSpec {
  return {
    name,
    nameFr: getIngredientFrName(name),
    normalizedName: name.toLowerCase(),
    quantity,
    unit,
    category,
    gramWeight,
    macros: { calories, proteinG, carbsG, fatG, fiberG },
  };
}

/**
 * 40 additional original bilingual FR/EN sport & health recipes
 * bringing the offline GymTrack recipe library to 64 curated recipes.
 */
export const EXTENDED_RAW_RECIPES: readonly ExtendedRecipeSpec[] = [
  // =========================================================================
  // BREAKFAST (10)
  // =========================================================================
  {
    id: 'lib-ext-banana-oat-protein-pancakes',
    titleFr: 'Pancakes protéinés avoine et banane',
    titleEn: 'Banana Oat Protein Pancakes',
    descriptionFr:
      'Pancakes moelleux sans sucre ajouté à la farine d’avoine, banane mûre, œufs et whey vanille.',
    descriptionEn:
      'Fluffy no-added-sugar pancakes made with oat flour, ripe banana, eggs, and vanilla whey.',
    prepMinutes: 8,
    cookMinutes: 10,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'balanced'],
    allergens: ['gluten', 'eggs', 'dairy'],
    mealSlots: ['BREAKFAST'],
    ingredients: [
      ing('Rolled oats', 60, 'g', 'GRAINS', 60, 227, 7.9, 40.6, 3.9, 6.1),
      ing('Banana', 1, 'piece', 'PRODUCE', 110, 98, 1.2, 25.1, 0.3, 2.9),
      ing('Whole eggs', 2, 'piece', 'PROTEIN', 100, 143, 12.6, 0.7, 9.5, 0),
      ing('Vanilla whey protein', 25, 'g', 'DAIRY', 25, 93, 21.2, 0.9, 0.5, 0),
    ],
    instructionsFr: [
      'Mixez les flocons d’avoine, la banane, les œufs et la whey jusqu’à obtenir une pâte homogène.',
      'Faites cuire 3 à 4 pancakes dans une poêle antiadhésive 2 minutes par face.',
    ],
    instructionsEn: [
      'Blend oats, banana, eggs, and whey into a smooth batter.',
      'Cook 3 to 4 pancakes on a non-stick skillet for 2 minutes per side.',
    ],
  },
  {
    id: 'lib-ext-skyr-raspberry-overnight-oats',
    titleFr: 'Overnight oats skyr et framboises',
    titleEn: 'Skyr & Raspberry Overnight Oats',
    descriptionFr:
      'Préparation rapide la veille avec skyr 0 %, flocons d’avoine, graines de chia et framboises fraîches.',
    descriptionEn:
      'Make-ahead creamy overnight oats with plain skyr, chia seeds, and fresh raspberries.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'balanced'],
    allergens: ['gluten', 'dairy'],
    mealSlots: ['BREAKFAST', 'SNACKS'],
    ingredients: [
      ing('Plain skyr', 200, 'g', 'DAIRY', 200, 126, 22, 8, 0.4, 0),
      ing('Rolled oats', 55, 'g', 'GRAINS', 55, 208, 7.3, 37.2, 3.6, 5.6),
      ing('Chia seeds', 15, 'g', 'PANTRY_STAPLES', 15, 73, 2.5, 6.3, 4.6, 5.2),
      ing('Fresh raspberries', 90, 'g', 'PRODUCE', 90, 47, 1.1, 10.7, 0.6, 5.9),
    ],
    instructionsFr: [
      'Mélangez le skyr, les flocons d’avoine, les graines de chia et 80 ml d’eau dans un bocal.',
      'Réfrigérez toute la nuit et ajoutez les framboises fraîches au moment de servir.',
    ],
    instructionsEn: [
      'Stir skyr, rolled oats, chia seeds, and 80 ml cold water in a jar.',
      'Chill overnight and top with fresh raspberries before serving.',
    ],
  },
  {
    id: 'lib-ext-avocado-poached-egg-toast',
    titleFr: 'Tartines avocat et œufs pochés sur pain complet',
    titleEn: 'Avocado & Poached Egg Whole-Wheat Toast',
    descriptionFr:
      'Grand classique riche en bons lipides et protéines sur pain complet grillé.',
    descriptionEn:
      'Hearty breakfast combining toasted whole-wheat bread, smashed avocado, and poached eggs.',
    prepMinutes: 8,
    cookMinutes: 6,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['vegetarian', 'dairy_free', 'balanced'],
    allergens: ['gluten', 'eggs'],
    mealSlots: ['BREAKFAST'],
    ingredients: [
      ing('Whole wheat bread', 70, 'g', 'GRAINS', 70, 173, 7.5, 30.2, 2.4, 4.8),
      ing('Avocado', 75, 'g', 'PRODUCE', 75, 120, 1.5, 6.4, 11, 5),
      ing('Whole eggs', 2, 'piece', 'PROTEIN', 100, 143, 12.6, 0.7, 9.5, 0),
      ing('Cherry tomatoes', 60, 'g', 'PRODUCE', 60, 11, 0.5, 2.3, 0.1, 0.7),
    ],
    instructionsFr: [
      'Faites griller les tranches de pain complet et écrasez l’avocat avec un filet de citron.',
      'Pochez les œufs 3 minutes dans une eau frémissante, déposez-les sur les tartines avec les tomates cerises.',
    ],
    instructionsEn: [
      'Toast the whole-wheat bread and mash the avocado with a squeeze of lemon.',
      'Poach eggs for 3 minutes in simmering water, place on toast, and serve with cherry tomatoes.',
    ],
  },
  {
    id: 'lib-ext-fromage-blanc-honey-walnuts',
    titleFr: 'Bol fromage blanc 0 %, noix et miel',
    titleEn: 'Nonfat Fromage Blanc, Walnuts & Honey Bowl',
    descriptionFr:
      'Petit-déjeuner français express riche en protéines lentes, oméga-3 et fibres.',
    descriptionEn:
      'Quick French high-protein breakfast bowl with nonfat fromage blanc, walnuts, pear, and honey.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'gluten_free', 'balanced'],
    allergens: ['dairy', 'tree_nuts'],
    mealSlots: ['BREAKFAST', 'SNACKS'],
    ingredients: [
      ing('Fromage blanc 0%', 250, 'g', 'DAIRY', 250, 118, 19.5, 9.5, 0.3, 0),
      ing('Walnuts', 25, 'g', 'PANTRY_STAPLES', 25, 164, 3.8, 3.4, 16.3, 1.7),
      ing('Fresh pear', 150, 'g', 'PRODUCE', 150, 86, 0.6, 22.8, 0.2, 4.7),
      ing('Flower honey', 15, 'g', 'PANTRY_STAPLES', 15, 46, 0, 12.4, 0, 0),
    ],
    instructionsFr: [
      'Versez le fromage blanc 0 % dans un grand bol et coupez la poire en dés.',
      'Ajoutez les cerneaux de noix concassés et nappez d’un filet de miel.',
    ],
    instructionsEn: [
      'Spoon nonfat fromage blanc into a bowl and dice the fresh pear.',
      'Top with chopped walnuts and drizzle with flower honey.',
    ],
  },
  {
    id: 'lib-ext-mushroom-emmental-omelette',
    titleFr: 'Omelette champignons et emmental',
    titleEn: 'Mushroom & Emmental Cheese Omelette',
    descriptionFr:
      'Omelette savoureuse et rassasiante pauvre en glucides, parfaite en sèche ou après séance matinale.',
    descriptionEn:
      'Savory low-carb omelette packed with sautéed button mushrooms and melted Emmental.',
    prepMinutes: 6,
    cookMinutes: 7,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'gluten_free'],
    allergens: ['eggs', 'dairy'],
    mealSlots: ['BREAKFAST', 'DINNER'],
    ingredients: [
      ing('Whole eggs', 3, 'piece', 'PROTEIN', 150, 215, 18.9, 1.1, 14.3, 0),
      ing('Button mushrooms', 120, 'g', 'PRODUCE', 120, 26, 3.7, 4, 0.4, 1.2),
      ing('Grated Emmental', 30, 'g', 'DAIRY', 30, 114, 8.6, 0.2, 8.9, 0),
      ing('Olive oil', 5, 'ml', 'PANTRY_STAPLES', 4.6, 41, 0, 0, 4.6, 0),
    ],
    instructionsFr: [
      'Faites revenir les champignons émincés 3 minutes dans l’huile d’olive.',
      'Versez les œufs battus, parsemez d’emmental râpé et pliez l’omelette baveuse.',
    ],
    instructionsEn: [
      'Sauté sliced mushrooms in olive oil for 3 minutes until golden.',
      'Pour in beaten eggs, sprinkle with grated Emmental, and fold when just set.',
    ],
  },
  {
    id: 'lib-ext-mass-gainer-pb-oat-smoothie',
    titleFr: 'Smoothie prise de masse avoine et cacahuète',
    titleEn: 'Bulk Oat & Peanut Butter Shake',
    descriptionFr:
      'Shake dense en calories propres (avoine, whey, banane, beurre de cacahuète) pour la prise de masse.',
    descriptionEn:
      'Calorie-dense whole-food shake built with oats, whey, banana, and peanut butter for lean bulking.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'balanced'],
    allergens: ['gluten', 'dairy', 'peanuts'],
    mealSlots: ['BREAKFAST', 'SNACKS'],
    ingredients: [
      ing('Rolled oats', 70, 'g', 'GRAINS', 70, 265, 9.2, 47.4, 4.6, 7.1),
      ing('Whey protein isolate', 35, 'g', 'DAIRY', 35, 130, 29.8, 1.2, 0.6, 0),
      ing(
        'Peanut butter',
        25,
        'g',
        'PANTRY_STAPLES',
        25,
        150,
        6.3,
        4.9,
        12.6,
        2,
      ),
      ing('Semi-skimmed milk', 300, 'ml', 'DAIRY', 309, 138, 9.9, 14.4, 4.5, 0),
      ing('Banana', 1, 'piece', 'PRODUCE', 118, 105, 1.3, 26.9, 0.4, 3.1),
    ],
    instructionsFr: [
      'Mixez d’abord les flocons d’avoine secs en poudre fine dans le blender.',
      'Ajoutez le lait, la whey, la banane et le beurre de cacahuète puis mixez 40 secondes.',
    ],
    instructionsEn: [
      'Pulse dry rolled oats into a fine powder in the blender first.',
      'Add milk, whey, banana, and peanut butter and blend for 40 seconds until silky.',
    ],
  },
  {
    id: 'lib-ext-turmeric-tofu-scramble',
    titleFr: 'Tofu brouillé au curcuma et épinards',
    titleEn: 'Turmeric Tofu & Spinach Scramble',
    descriptionFr:
      'Alternative 100 % végétale riche en protéines, sans gluten et prête en 12 minutes.',
    descriptionEn:
      '100% plant-based high-protein breakfast scramble with firm tofu, turmeric, and baby spinach.',
    prepMinutes: 6,
    cookMinutes: 6,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: [
      'high_protein',
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
    ],
    allergens: ['soy'],
    mealSlots: ['BREAKFAST', 'LUNCH'],
    ingredients: [
      ing('Firm tofu', 180, 'g', 'PROTEIN', 180, 259, 28.4, 5, 15.7, 4.1),
      ing('Baby spinach', 70, 'g', 'PRODUCE', 70, 16, 2, 2.5, 0.3, 1.5),
      ing('Red bell pepper', 80, 'g', 'PRODUCE', 80, 25, 0.8, 4.8, 0.2, 1.7),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Émiettez le tofu ferme à la fourchette et faites-le revenir avec les dés de poivron et une pincée de curcuma.',
      'Ajoutez les épinards frais 2 minutes avant la fin, poivrez et servez chaud.',
    ],
    instructionsEn: [
      'Crumble firm tofu with a fork and sauté with diced red pepper and a pinch of turmeric.',
      'Fold in fresh spinach for the final 2 minutes, season with black pepper, and serve warm.',
    ],
  },
  {
    id: 'lib-ext-protein-french-toast',
    titleFr: 'Pain perdu protéiné à la cannelle',
    titleEn: 'Cinnamon High-Protein French Toast',
    descriptionFr:
      'Tranches de pain complet dorées dans un appareil œufs-lait-cannelle et garnies de fraises.',
    descriptionEn:
      'Whole-wheat slices soaked in a high-protein egg-white custard with cinnamon and strawberries.',
    prepMinutes: 7,
    cookMinutes: 8,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'balanced'],
    allergens: ['gluten', 'eggs', 'dairy'],
    mealSlots: ['BREAKFAST'],
    ingredients: [
      ing('Whole wheat bread', 80, 'g', 'GRAINS', 80, 198, 8.6, 34.5, 2.7, 5.4),
      ing('Egg whites', 150, 'g', 'PROTEIN', 150, 78, 16.4, 1.1, 0.3, 0),
      ing('Whole egg', 1, 'piece', 'PROTEIN', 50, 72, 6.3, 0.4, 4.8, 0),
      ing('Semi-skimmed milk', 60, 'ml', 'DAIRY', 62, 28, 2, 2.9, 0.9, 0),
      ing('Fresh strawberries', 100, 'g', 'PRODUCE', 100, 32, 0.7, 7.7, 0.3, 2),
    ],
    instructionsFr: [
      'Fouettez l’œuf, les blancs d’œufs, le lait et la cannelle puis imbibez le pain complet.',
      'Dorez 3 minutes de chaque côté à la poêle et servez avec les fraises coupées.',
    ],
    instructionsEn: [
      'Whisk egg, egg whites, milk, and cinnamon, then soak the whole-wheat slices.',
      'Pan-sear 3 minutes per side until golden and top with sliced strawberries.',
    ],
  },
  {
    id: 'lib-ext-mango-coconut-chia-pudding',
    titleFr: 'Chia pudding mangue et lait d’amande',
    titleEn: 'Mango & Almond Milk Chia Pudding',
    descriptionFr:
      'Pudding végétal sans gluten riche en fibres, vitamine C et protéines de pois.',
    descriptionEn:
      'Gluten-free vegan chia pudding boosted with pea protein and fresh diced mango.',
    prepMinutes: 6,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: [
      'high_protein',
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
    ],
    allergens: ['tree_nuts'],
    mealSlots: ['BREAKFAST', 'SNACKS'],
    ingredients: [
      ing('Chia seeds', 30, 'g', 'PANTRY_STAPLES', 30, 146, 5, 12.6, 9.2, 10.3),
      ing(
        'Unsweetened almond drink',
        220,
        'ml',
        'BEVERAGES',
        220,
        33,
        1.1,
        0.7,
        2.6,
        0.7,
      ),
      ing(
        'Pea protein isolate',
        25,
        'g',
        'PANTRY_STAPLES',
        25,
        96,
        20,
        1.3,
        1.5,
        0.8,
      ),
      ing('Fresh mango', 120, 'g', 'PRODUCE', 120, 72, 1, 18, 0.5, 1.9),
    ],
    instructionsFr: [
      'Fouettez la boisson amande avec la protéine de pois puis incorporez les graines de chia.',
      'Laissez prendre 20 minutes au frais et garnissez de dés de mangue fraîche.',
    ],
    instructionsEn: [
      'Whisk pea protein into almond drink and stir in chia seeds evenly.',
      'Chill for at least 20 minutes and top with fresh diced mango.',
    ],
  },
  {
    id: 'lib-ext-buckwheat-ham-egg-galette',
    titleFr: 'Galette sarrasin jambon blanc et œuf',
    titleEn: 'Buckwheat Ham & Egg Savory Crepe',
    descriptionFr:
      'Galette bretonne sans gluten riche en protéines, idéale pour un petit-déjeuner salé ou un déjeuner rapide.',
    descriptionEn:
      'Naturally gluten-free French buckwheat crepe filled with lean cooked ham and a sunny-side egg.',
    prepMinutes: 10,
    cookMinutes: 8,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['eggs'],
    mealSlots: ['BREAKFAST', 'LUNCH'],
    ingredients: [
      ing('Buckwheat flour', 60, 'g', 'GRAINS', 60, 201, 7.6, 42.4, 1.9, 6),
      ing('Lean cooked ham', 80, 'g', 'PROTEIN', 80, 90, 17.2, 0.6, 2, 0),
      ing('Whole eggs', 2, 'piece', 'PROTEIN', 100, 143, 12.6, 0.7, 9.5, 0),
      ing('Baby spinach', 50, 'g', 'PRODUCE', 50, 12, 1.5, 1.8, 0.2, 1.1),
    ],
    instructionsFr: [
      'Délayez la farine de sarrasin avec 140 ml d’eau et une pincée de sel, puis cuisez la galette à la poêle.',
      'Ajoutez le jambon, les épinards et les œufs au centre, repliez les bords et servez dès que le blanc est pris.',
    ],
    instructionsEn: [
      'Whisk buckwheat flour with 140 ml water and salt, then cook a thin crepe in a hot skillet.',
      'Add ham, spinach, and eggs to the center, fold the edges, and serve once egg whites are set.',
    ],
  },

  // =========================================================================
  // LUNCH (12)
  // =========================================================================
  {
    id: 'lib-ext-turkey-basmati-broccoli-cut',
    titleFr: 'Bol sèche dinde, riz basmati et brocoli',
    titleEn: 'Lean Cut Turkey, Basmati & Broccoli Bowl',
    descriptionFr:
      'Assiette ultra-propre riche en protéines maigres et pauvre en lipides, taillée pour la sèche.',
    descriptionEn:
      'Clean high-protein, low-fat meal prep bowl with seared turkey breast, basmati rice, and steamed broccoli.',
    prepMinutes: 10,
    cookMinutes: 15,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: [],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing('Turkey breast cooked', 180, 'g', 'PROTEIN', 180, 243, 54, 0, 2.7, 0),
      ing(
        'Cooked white rice',
        170,
        'g',
        'GRAINS',
        170,
        221,
        4.6,
        47.9,
        0.5,
        0.7,
      ),
      ing('Steamed broccoli', 180, 'g', 'PRODUCE', 180, 63, 4.3, 13, 0.7, 5.9),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Saisissez l’escalope de dinde coupée en lanières avec herbes de Provence et citron.',
      'Assemblez avec le riz basmati cuit, le brocoli vapeur et un filet d’huile d’olive vierge.',
    ],
    instructionsEn: [
      'Pan-sear sliced turkey breast with herbs and lemon juice.',
      'Serve alongside cooked basmati rice and steamed broccoli finished with olive oil.',
    ],
  },
  {
    id: 'lib-ext-salmon-avocado-edamame-poke',
    titleFr: 'Poke bowl saumon, avocat et edamame',
    titleEn: 'Salmon, Avocado & Edamame Poke Bowl',
    descriptionFr:
      'Bol complet riche en oméga-3, protéines marines et végétales sur lit de riz vinaigré.',
    descriptionEn:
      'Omega-3 rich poke bowl pairing baked or fresh salmon, avocado, edamame, cucumber, and rice.',
    prepMinutes: 12,
    cookMinutes: 12,
    totalServings: 1,
    budgetLevel: 'FLEXIBLE',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['fish', 'soy'],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing('Atlantic salmon', 140, 'g', 'PROTEIN', 140, 288, 30.9, 0, 17.4, 0),
      ing(
        'Cooked white rice',
        150,
        'g',
        'GRAINS',
        150,
        195,
        4.1,
        42.3,
        0.5,
        0.6,
      ),
      ing('Edamame cooked', 80, 'g', 'PRODUCE', 80, 97, 9.5, 7.1, 4.2, 4.2),
      ing('Avocado', 60, 'g', 'PRODUCE', 60, 96, 1.2, 5.1, 8.8, 4),
      ing('Cucumber', 80, 'g', 'PRODUCE', 80, 12, 0.6, 2.5, 0.1, 0.4),
    ],
    instructionsFr: [
      'Disposez le riz tiède au fond du bol puis répartissez les edamames et le concombre en rondelles.',
      'Ajoutez le saumon en dés et les tranches d’avocat, puis assaisonnez de sauce soja tamari sans gluten.',
    ],
    instructionsEn: [
      'Place warm rice in a bowl and arrange edamame and sliced cucumber around the edge.',
      'Top with diced salmon and sliced avocado, then drizzle with gluten-free tamari.',
    ],
  },
  {
    id: 'lib-ext-lentil-feta-beetroot-salad',
    titleFr: 'Salade lentilles vertes, feta et betterave',
    titleEn: 'Green Lentil, Feta & Beetroot Salad',
    descriptionFr:
      'Salade végétarienne riche en fer, fibres et protéines sans cuisson supplémentaire.',
    descriptionEn:
      'No-cook vegetarian salad rich in plant iron and fiber with cooked lentils, beetroot, feta, and walnuts.',
    prepMinutes: 8,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['vegetarian', 'gluten_free', 'balanced'],
    allergens: ['dairy', 'tree_nuts'],
    mealSlots: ['LUNCH'],
    ingredients: [
      ing(
        'Cooked green lentils',
        180,
        'g',
        'PANTRY_STAPLES',
        180,
        209,
        16.2,
        36.2,
        0.7,
        14.2,
      ),
      ing('Cooked beetroot', 120, 'g', 'PRODUCE', 120, 53, 2, 11.5, 0.2, 2.4),
      ing('Greek feta cheese', 45, 'g', 'DAIRY', 45, 119, 6.4, 1.8, 9.6, 0),
      ing('Walnuts', 15, 'g', 'PANTRY_STAPLES', 15, 98, 2.3, 2.1, 9.8, 1),
      ing('Arugula', 40, 'g', 'PRODUCE', 40, 9, 0.9, 1.3, 0.2, 0.6),
    ],
    instructionsFr: [
      'Rincez les lentilles cuites et mélangez-les avec la roquette et la betterave coupée en cubes.',
      'Émiettez la feta et les noix par-dessus, puis assaisonnez au vinaigre balsamique.',
    ],
    instructionsEn: [
      'Toss cooked lentils with arugula and diced beetroot in a large bowl.',
      'Crumble feta and walnuts over the top and dress with balsamic vinegar.',
    ],
  },
  {
    id: 'lib-ext-chicken-hummus-wrap',
    titleFr: 'Wrap express poulet grillé et houmous',
    titleEn: 'Quick Grilled Chicken & Hummus Wrap',
    descriptionFr:
      'Déjeuner nomade prêt en 8 minutes avec tortilla complète, blanc de poulet, houmous et crudités.',
    descriptionEn:
      'Portable 8-minute lunch wrap stuffed with grilled chicken breast, classic hummus, and crisp veggies.',
    prepMinutes: 8,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'dairy_free', 'balanced'],
    allergens: ['gluten', 'sesame'],
    mealSlots: ['LUNCH'],
    ingredients: [
      ing(
        'Whole wheat tortilla',
        60,
        'g',
        'GRAINS',
        60,
        177,
        5.3,
        28.8,
        4.1,
        3.9,
      ),
      ing(
        'Grilled chicken breast',
        140,
        'g',
        'PROTEIN',
        140,
        231,
        43.4,
        0,
        5,
        0,
      ),
      ing(
        'Classic hummus',
        45,
        'g',
        'PANTRY_STAPLES',
        45,
        99,
        3.3,
        7,
        6.4,
        2.3,
      ),
      ing('Fresh tomato', 70, 'g', 'PRODUCE', 70, 13, 0.6, 2.7, 0.1, 0.8),
      ing('Arugula', 30, 'g', 'PRODUCE', 30, 7, 0.7, 1, 0.2, 0.5),
    ],
    instructionsFr: [
      'Tartinez la tortilla de houmous puis garnissez de poulet en lanières, tomates et roquette.',
      'Roulez bien serré, coupez en deux en biais et dégustez immédiatement ou à emporter.',
    ],
    instructionsEn: [
      'Spread hummus across the tortilla and layer sliced chicken, tomato, and arugula.',
      'Roll tightly, slice in half diagonally, and enjoy fresh or packed to go.',
    ],
  },
  {
    id: 'lib-ext-whole-pasta-tuna-olives',
    titleFr: 'Pâtes complètes au thon, tomates et olives',
    titleEn: 'Whole-Wheat Tuna, Tomato & Olive Pasta',
    descriptionFr:
      'Plat méditerranéen économique et rapide, riche en glucides complexes et protéines.',
    descriptionEn:
      'Budget-friendly Mediterranean pasta tossed with canned tuna, cherry tomatoes, and green olives.',
    prepMinutes: 8,
    cookMinutes: 10,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'dairy_free', 'balanced'],
    allergens: ['gluten', 'fish'],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing(
        'Whole wheat pasta cooked',
        220,
        'g',
        'GRAINS',
        220,
        273,
        11.7,
        58.3,
        1.1,
        8.6,
      ),
      ing(
        'Canned tuna in water',
        140,
        'g',
        'PROTEIN',
        140,
        162,
        35.7,
        0,
        1.1,
        0,
      ),
      ing('Fresh tomato', 150, 'g', 'PRODUCE', 150, 27, 1.4, 5.9, 0.3, 1.8),
      ing('Green olives', 30, 'g', 'PANTRY_STAPLES', 30, 44, 0.3, 1.1, 4.6, 1),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Faites revenir les tomates concassées 4 minutes dans l’huile d’olive avec de l’origan.',
      'Incorporez le thon égoutté, les olives tranchées et les pâtes complètes al dente.',
    ],
    instructionsEn: [
      'Simmer chopped tomatoes with olive oil and oregano for 4 minutes.',
      'Fold in drained tuna, sliced olives, and al dente whole-wheat pasta.',
    ],
  },
  {
    id: 'lib-ext-black-bean-quinoa-chili',
    titleFr: 'Chili végétalien haricots noirs et quinoa',
    titleEn: 'Vegan Black Bean & Quinoa Chili',
    descriptionFr:
      'Chili complet 100 % végétal et sans gluten, riche en protéines végétales et fibres.',
    descriptionEn:
      'Hearty gluten-free vegan chili combining black beans, quinoa, red bell pepper, and sweet corn.',
    prepMinutes: 12,
    cookMinutes: 20,
    totalServings: 2,
    budgetLevel: 'LOW',
    dietaryTags: [
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
      'balanced',
    ],
    allergens: [],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing(
        'Cooked black beans',
        320,
        'g',
        'PANTRY_STAPLES',
        320,
        422,
        28.5,
        75.8,
        1.6,
        27.8,
      ),
      ing('Cooked quinoa', 260, 'g', 'GRAINS', 260, 312, 11.4, 55.4, 4.9, 7.3),
      ing('Red bell pepper', 150, 'g', 'PRODUCE', 150, 47, 1.5, 9, 0.5, 3.2),
      ing(
        'Sweet corn',
        140,
        'g',
        'PANTRY_STAPLES',
        140,
        120,
        4.5,
        26.2,
        1.7,
        3.4,
      ),
      ing('Fresh tomato', 250, 'g', 'PRODUCE', 250, 45, 2.3, 9.8, 0.5, 3),
      ing('Olive oil', 10, 'ml', 'PANTRY_STAPLES', 9.2, 81, 0, 0, 9.2, 0),
    ],
    instructionsFr: [
      'Faites revenir le poivron en dés dans l’huile d’olive avec cumin et paprika fumé.',
      'Ajoutez les tomates, haricots noirs, maïs et quinoa, puis laissez mijoter 15 minutes à feu doux.',
    ],
    instructionsEn: [
      'Sauté diced bell pepper in olive oil with cumin and smoked paprika.',
      'Stir in tomatoes, black beans, corn, and quinoa, then simmer gently for 15 minutes.',
    ],
  },
  {
    id: 'lib-ext-pork-tenderloin-sweet-potato',
    titleFr: 'Filet mignon de porc, patate douce et haricots verts',
    titleEn: 'Pork Tenderloin, Sweet Potato & Green Beans',
    descriptionFr:
      'Viande tendre très maigre accompagnée de patate douce rôtie et haricots verts croquants.',
    descriptionEn:
      'Lean pork tenderloin paired with baked sweet potato and crisp steamed green beans.',
    prepMinutes: 12,
    cookMinutes: 25,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: [],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing(
        'Pork tenderloin cooked',
        160,
        'g',
        'PROTEIN',
        160,
        229,
        41.9,
        0,
        5.6,
        0,
      ),
      ing(
        'Baked sweet potato',
        220,
        'g',
        'PRODUCE',
        220,
        198,
        4.4,
        45.5,
        0.4,
        7.3,
      ),
      ing(
        'Green beans cooked',
        150,
        'g',
        'PRODUCE',
        150,
        47,
        2.7,
        9.6,
        0.3,
        4.8,
      ),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Enfournez la patate douce en quartiers à 200 °C pendant 25 minutes.',
      'Saisissez les médaillons de filet mignon à la poêle et servez avec les haricots verts vapeur.',
    ],
    instructionsEn: [
      'Roast sweet potato wedges at 200 °C for 25 minutes until tender.',
      'Pan-sear pork tenderloin medallions and plate with steamed green beans.',
    ],
  },
  {
    id: 'lib-ext-chickpea-spinach-coconut-curry',
    titleFr: 'Curry de pois chiches, épinards et riz complet',
    titleEn: 'Chickpea & Spinach Coconut Curry',
    descriptionFr:
      'Curry végétalien parfumé, sans gluten et sans allergènes majeurs, parfait en batch cooking.',
    descriptionEn:
      'Aromatic vegan gluten-free chickpea and spinach curry served over brown rice.',
    prepMinutes: 10,
    cookMinutes: 18,
    totalServings: 2,
    budgetLevel: 'LOW',
    dietaryTags: [
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
      'balanced',
    ],
    allergens: [],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing(
        'Cooked chickpeas',
        320,
        'g',
        'PANTRY_STAPLES',
        320,
        525,
        28.5,
        87.7,
        8.3,
        24.3,
      ),
      ing('Cooked brown rice', 260, 'g', 'GRAINS', 260, 320, 7, 66.6, 2.6, 4.2),
      ing('Baby spinach', 120, 'g', 'PRODUCE', 120, 28, 3.5, 4.3, 0.5, 2.6),
      ing('Fresh tomato', 200, 'g', 'PRODUCE', 200, 36, 1.8, 7.8, 0.4, 2.4),
      ing('Coconut oil', 12, 'g', 'PANTRY_STAPLES', 12, 107, 0, 0, 12, 0),
    ],
    instructionsFr: [
      'Faites revenir le curry en poudre et les tomates dans l’huile de coco pendant 4 minutes.',
      'Ajoutez les pois chiches et 100 ml d’eau, mijotez 12 minutes, incorporez les épinards et servez avec le riz complet.',
    ],
    instructionsEn: [
      'Bloom curry powder and diced tomatoes in coconut oil for 4 minutes.',
      'Simmer with chickpeas and 100 ml water for 12 minutes, wilt in spinach, and serve over brown rice.',
    ],
  },
  {
    id: 'lib-ext-nicoise-protein-salad',
    titleFr: 'Salade niçoise protéinée thon et œufs',
    titleEn: 'High-Protein Tuna & Egg Niçoise Salad',
    descriptionFr:
      'Salade complète fraîcheur à la française avec thon au naturel, œufs durs, pommes de terre et haricots verts.',
    descriptionEn:
      'Classic French Niçoise salad loaded with lean tuna, boiled eggs, baby potatoes, and green beans.',
    prepMinutes: 12,
    cookMinutes: 10,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['fish', 'eggs'],
    mealSlots: ['LUNCH'],
    ingredients: [
      ing(
        'Canned tuna in water',
        140,
        'g',
        'PROTEIN',
        140,
        162,
        35.7,
        0,
        1.1,
        0,
      ),
      ing('Whole eggs', 2, 'piece', 'PROTEIN', 100, 143, 12.6, 0.7, 9.5, 0),
      ing('Boiled potato', 150, 'g', 'PRODUCE', 150, 129, 2.9, 30, 0.2, 2.7),
      ing(
        'Green beans cooked',
        120,
        'g',
        'PRODUCE',
        120,
        37,
        2.2,
        7.7,
        0.2,
        3.8,
      ),
      ing('Fresh tomato', 120, 'g', 'PRODUCE', 120, 22, 1.1, 4.7, 0.2, 1.4),
      ing('Olive oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Disposez les pommes de terre cuites, haricots verts et quartiers de tomate dans une assiette creuse.',
      'Ajoutez le thon émietté, les œufs durs coupés en deux et arrosez d’huile d’olive et citron.',
    ],
    instructionsEn: [
      'Arrange boiled potatoes, green beans, and tomato wedges on a plate.',
      'Top with flaked tuna and halved hard-boiled eggs, then drizzle with olive oil and lemon.',
    ],
  },
  {
    id: 'lib-ext-beef-brown-rice-bulk-bowl',
    titleFr: 'Bol prise de masse bœuf 5 %, riz complet et avocat',
    titleEn: 'Bulk Lean Beef, Brown Rice & Avocado Bowl',
    descriptionFr:
      'Bol généreux riche en protéines, fer héminique et glucides complexes pour soutenir les séances lourdes.',
    descriptionEn:
      'High-energy bulking bowl combining 5% lean beef, brown rice, roasted bell peppers, and avocado.',
    prepMinutes: 10,
    cookMinutes: 12,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: [],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing('Lean ground beef 5%', 180, 'g', 'PROTEIN', 180, 295, 47, 0, 11.2, 0),
      ing(
        'Cooked brown rice',
        240,
        'g',
        'GRAINS',
        240,
        295,
        6.5,
        61.4,
        2.4,
        3.8,
      ),
      ing('Red bell pepper', 100, 'g', 'PRODUCE', 100, 31, 1, 6, 0.3, 2.1),
      ing('Avocado', 75, 'g', 'PRODUCE', 75, 120, 1.5, 6.4, 11, 5),
    ],
    instructionsFr: [
      'Faites dorer le bœuf haché 5 % avec les lanières de poivron et des épices tex-mex.',
      'Servez sur le riz complet chaud et complétez avec un demi-avocat tranché.',
    ],
    instructionsEn: [
      'Brown the 5% lean ground beef with sliced bell pepper and mild chili spices.',
      'Serve over warm brown rice and finish with sliced avocado.',
    ],
  },
  {
    id: 'lib-ext-bulgur-chicken-tabbouleh',
    titleFr: 'Taboulé boulgour au poulet et menthe',
    titleEn: 'Chicken & Mint Bulgur Tabbouleh',
    descriptionFr:
      'Salade fraîcheur riche en protéines et fibres, parfaite pour la lunchbox.',
    descriptionEn:
      'Refreshing high-protein lunchbox tabbouleh with fluffy bulgur, chicken breast, cucumber, and mint.',
    prepMinutes: 12,
    cookMinutes: 10,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'dairy_free', 'balanced'],
    allergens: ['gluten'],
    mealSlots: ['LUNCH'],
    ingredients: [
      ing('Cooked bulgur', 180, 'g', 'GRAINS', 180, 202, 7, 41, 0.7, 8.1),
      ing(
        'Grilled chicken breast',
        150,
        'g',
        'PROTEIN',
        150,
        248,
        46.5,
        0,
        5.4,
        0,
      ),
      ing('Cucumber', 100, 'g', 'PRODUCE', 100, 15, 0.7, 3.1, 0.1, 0.5),
      ing('Fresh tomato', 120, 'g', 'PRODUCE', 120, 22, 1.1, 4.7, 0.2, 1.4),
      ing('Olive oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Mélangez le boulgour refroidi avec les dés de concombre, tomate, persil et menthe ciselée.',
      'Ajoutez le blanc de poulet grillé en cubes et assaisonnez d’huile d’olive et jus de citron.',
    ],
    instructionsEn: [
      'Combine cooled bulgur with diced cucumber, tomato, parsley, and chopped mint.',
      'Fold in cubed grilled chicken breast and dress with olive oil and lemon juice.',
    ],
  },
  {
    id: 'lib-ext-tempeh-sweet-potato-bowl',
    titleFr: 'Bol tempeh grillé, patate douce et brocoli',
    titleEn: 'Roasted Tempeh, Sweet Potato & Broccoli Bowl',
    descriptionFr:
      'Bol végétalien haute densité protéique, sans gluten et riche en micronutriments.',
    descriptionEn:
      'High-protein gluten-free vegan power bowl with seared tempeh, roasted sweet potato, and tahini drizzle.',
    prepMinutes: 12,
    cookMinutes: 20,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: [
      'high_protein',
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
    ],
    allergens: ['soy', 'sesame'],
    mealSlots: ['LUNCH', 'DINNER'],
    ingredients: [
      ing('Plain tempeh', 150, 'g', 'PROTEIN', 150, 290, 30.5, 11.4, 16.2, 8.3),
      ing(
        'Baked sweet potato',
        200,
        'g',
        'PRODUCE',
        200,
        180,
        4,
        41.4,
        0.4,
        6.6,
      ),
      ing('Steamed broccoli', 150, 'g', 'PRODUCE', 150, 53, 3.6, 10.8, 0.6, 5),
      ing('Tahini', 15, 'g', 'PANTRY_STAPLES', 15, 89, 2.6, 3.2, 8.1, 1.4),
    ],
    instructionsFr: [
      'Faites rôtir la patate douce en dés au four et dorez les tranches de tempeh à la poêle.',
      'Assemblez avec le brocoli vapeur et nappez de tahini détendu au jus de citron.',
    ],
    instructionsEn: [
      'Roast cubed sweet potato in the oven and pan-sear sliced tempeh until crisp.',
      'Assemble with steamed broccoli and drizzle with lemon-thinned tahini.',
    ],
  },

  // =========================================================================
  // DINNER (10)
  // =========================================================================
  {
    id: 'lib-ext-cod-zucchini-quinoa',
    titleFr: 'Dos de cabillaud, courgettes et quinoa',
    titleEn: 'Baked Cod, Zucchini & Quinoa',
    descriptionFr:
      'Dîner léger et digeste riche en protéines maigres, idéal en période de sèche.',
    descriptionEn:
      'Light, easy-to-digest high-protein dinner pairing baked cod fillet with sautéed zucchini and quinoa.',
    prepMinutes: 10,
    cookMinutes: 15,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['fish'],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing('Cod fillet', 180, 'g', 'PROTEIN', 180, 189, 41, 0, 1.6, 0),
      ing('Cooked quinoa', 160, 'g', 'GRAINS', 160, 192, 7, 34.1, 3, 4.5),
      ing('Zucchini cooked', 200, 'g', 'PRODUCE', 200, 36, 2.4, 6.2, 0.6, 2.2),
      ing('Olive oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Cuisez le dos de cabillaud au four 14 minutes à 190 °C avec citron et aneth.',
      'Faites sauter les courgettes dans l’huile d’olive et servez avec le quinoa chaud.',
    ],
    instructionsEn: [
      'Bake cod fillet at 190 °C for 14 minutes with lemon slices and dill.',
      'Sauté zucchini in olive oil and plate alongside warm quinoa.',
    ],
  },
  {
    id: 'lib-ext-trout-leeks-potatoes',
    titleFr: 'Filet de truite, fondue de poireaux et pommes de terre',
    titleEn: 'Rainbow Trout, Braised Leeks & Steamed Potatoes',
    descriptionFr:
      'Recette française équilibrée riche en vitamine D, oméga-3 et potassium.',
    descriptionEn:
      'Balanced French dinner featuring rainbow trout rich in vitamin D with tender leeks and steamed potatoes.',
    prepMinutes: 12,
    cookMinutes: 18,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['fish'],
    mealSlots: ['DINNER'],
    ingredients: [
      ing('Rainbow trout', 160, 'g', 'PROTEIN', 160, 240, 36.6, 0, 9.9, 0),
      ing('Cooked leek', 180, 'g', 'PRODUCE', 180, 56, 1.6, 11.7, 0.4, 4.5),
      ing('Boiled potato', 200, 'g', 'PRODUCE', 200, 172, 3.8, 40, 0.2, 3.6),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Faites fondre les poireaux émincés à couvert pendant 12 minutes dans un filet d’huile d’olive et un fond d’eau.',
      'Poêlez la truite côté peau 5 minutes et servez avec les pommes de terre vapeur.',
    ],
    instructionsEn: [
      'Braise sliced leeks covered with olive oil and a splash of water for 12 minutes.',
      'Pan-sear trout skin-side down for 5 minutes and serve with steamed potatoes.',
    ],
  },
  {
    id: 'lib-ext-veal-mushroom-polenta',
    titleFr: 'Escalope de veau aux champignons et polenta crémeuse',
    titleEn: 'Veal Cutlet, Mushrooms & Creamy Polenta',
    descriptionFr:
      'Dîner réconfortant sans gluten combinant escalope de veau tendre, champignons sautés et polenta.',
    descriptionEn:
      'Comforting gluten-free dinner combining tender veal cutlet, sautéed mushrooms, and creamy polenta.',
    prepMinutes: 10,
    cookMinutes: 15,
    totalServings: 1,
    budgetLevel: 'FLEXIBLE',
    dietaryTags: ['high_protein', 'gluten_free', 'balanced'],
    allergens: ['dairy'],
    mealSlots: ['DINNER'],
    ingredients: [
      ing('Veal cutlet', 150, 'g', 'PROTEIN', 150, 234, 42.2, 0, 6.6, 0),
      ing('Cooked polenta', 220, 'g', 'GRAINS', 220, 172, 4, 36.3, 0.9, 2.2),
      ing('Button mushrooms', 150, 'g', 'PRODUCE', 150, 33, 4.7, 5, 0.5, 1.5),
      ing('Light cream 15%', 30, 'g', 'DAIRY', 30, 49, 0.8, 1.2, 4.5, 0),
    ],
    instructionsFr: [
      'Saisissez l’escalope de veau et les champignons émincés à feu vif puis déglacez avec la crème légère.',
      'Servez immédiatement sur la polenta chaude.',
    ],
    instructionsEn: [
      'Sear veal cutlet and sliced mushrooms over high heat, then finish with light cream.',
      'Spoon immediately over hot creamy polenta.',
    ],
  },
  {
    id: 'lib-ext-garlic-shrimp-asparagus-rice',
    titleFr: 'Crevettes sautées à l’ail, asperges et riz',
    titleEn: 'Garlic Shrimp, Asparagus & Rice Stir-Fry',
    descriptionFr:
      'Dîner express prêt en moins de 15 minutes, très riche en protéines et léger en calories.',
    descriptionEn:
      'Under-15-minute high-protein stir-fry with pink shrimp, green asparagus, garlic, and steamed rice.',
    prepMinutes: 6,
    cookMinutes: 8,
    totalServings: 1,
    budgetLevel: 'FLEXIBLE',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['shellfish'],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing('Cooked shrimp', 180, 'g', 'PROTEIN', 180, 178, 43.2, 0.4, 0.5, 0),
      ing('Green asparagus', 150, 'g', 'PRODUCE', 150, 33, 3.6, 6.2, 0.3, 3),
      ing(
        'Cooked white rice',
        170,
        'g',
        'GRAINS',
        170,
        221,
        4.6,
        47.9,
        0.5,
        0.7,
      ),
      ing('Olive oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Faites sauter les asperges tronçonnées 5 minutes dans l’huile d’olive avec de l’ail haché.',
      'Ajoutez les crevettes décortiquées 2 minutes et servez aussitôt sur le riz chaud.',
    ],
    instructionsEn: [
      'Stir-fry trimmed asparagus spears in olive oil with minced garlic for 5 minutes.',
      'Toss in peeled shrimp for 2 minutes and serve over steamed rice.',
    ],
  },
  {
    id: 'lib-ext-seitan-veggie-stirfry',
    titleFr: 'Sauté de seitan aux légumes et riz',
    titleEn: 'High-Protein Seitan & Vegetable Stir-Fry',
    descriptionFr:
      'Poêlée végétalienne riche en protéines (40 g+) avec seitan doré, brocoli et poivron rouge.',
    descriptionEn:
      '40g+ protein vegan stir-fry with seared seitan, crisp broccoli, red bell pepper, and white rice.',
    prepMinutes: 10,
    cookMinutes: 12,
    totalServings: 1,
    budgetLevel: 'MEDIUM',
    dietaryTags: [
      'high_protein',
      'vegan',
      'vegetarian',
      'dairy_free',
      'balanced',
    ],
    allergens: ['gluten'],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing('Plain seitan', 150, 'g', 'PROTEIN', 150, 222, 38.3, 9.8, 3, 1.8),
      ing(
        'Cooked white rice',
        160,
        'g',
        'GRAINS',
        160,
        208,
        4.3,
        45.1,
        0.5,
        0.6,
      ),
      ing('Steamed broccoli', 130, 'g', 'PRODUCE', 130, 46, 3.1, 9.4, 0.5, 4.3),
      ing('Red bell pepper', 90, 'g', 'PRODUCE', 90, 28, 0.9, 5.4, 0.3, 1.9),
      ing('Rapeseed oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Faites dorer les lamelles de seitan dans l’huile de colza avec du gingembre râpé.',
      'Ajoutez brocoli et poivron 4 minutes au wok puis servez avec le riz.',
    ],
    instructionsEn: [
      'Sear sliced seitan in rapeseed oil with grated ginger until browned.',
      'Stir-fry broccoli and red pepper for 4 minutes and serve with steamed rice.',
    ],
  },
  {
    id: 'lib-ext-flank-steak-green-beans-potatoes',
    titleFr: 'Bavette grillée, pommes de terre et haricots verts',
    titleEn: 'Grilled Flank Steak, Potatoes & Green Beans',
    descriptionFr:
      'Assiette bistrot équilibrée et sans gluten, riche en protéines, zinc et vitamine B12.',
    descriptionEn:
      'Classic gluten-free bistro plate combining grilled flank steak, boiled potatoes, and green beans.',
    prepMinutes: 10,
    cookMinutes: 15,
    totalServings: 1,
    budgetLevel: 'FLEXIBLE',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: [],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing('Flank steak grilled', 160, 'g', 'PROTEIN', 160, 307, 44, 0, 13.6, 0),
      ing('Boiled potato', 220, 'g', 'PRODUCE', 220, 189, 4.2, 44, 0.2, 4),
      ing(
        'Green beans cooked',
        160,
        'g',
        'PRODUCE',
        160,
        50,
        2.9,
        10.2,
        0.3,
        5.1,
      ),
      ing('Olive oil', 5, 'ml', 'PANTRY_STAPLES', 4.6, 41, 0, 0, 4.6, 0),
    ],
    instructionsFr: [
      'Saisissez la bavette 2 à 3 minutes par face selon la cuisson souhaitée puis laissez reposer 3 minutes.',
      'Servez avec les pommes de terre vapeur et haricots verts arrosés d’un filet d’huile d’olive.',
    ],
    instructionsEn: [
      'Grill flank steak 2 to 3 minutes per side to desired doneness and rest for 3 minutes.',
      'Plate with boiled potatoes and green beans tossed in olive oil.',
    ],
  },
  {
    id: 'lib-ext-baked-sea-bream-eggplant',
    titleFr: 'Dorade au four, aubergines et tomates rôties',
    titleEn: 'Oven-Baked Sea Bream & Roasted Eggplant',
    descriptionFr:
      'Dîner méditerranéen pauvre en glucides et riche en protéines marines.',
    descriptionEn:
      'Low-carb Mediterranean dinner of baked sea bream over roasted eggplant, tomatoes, and potatoes.',
    prepMinutes: 12,
    cookMinutes: 25,
    totalServings: 1,
    budgetLevel: 'FLEXIBLE',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['fish'],
    mealSlots: ['DINNER'],
    ingredients: [
      ing('Sea bream cooked', 170, 'g', 'PROTEIN', 170, 230, 39.4, 0, 7.1, 0),
      ing('Eggplant cooked', 180, 'g', 'PRODUCE', 180, 50, 1.6, 11.2, 0.4, 4.5),
      ing('Fresh tomato', 150, 'g', 'PRODUCE', 150, 27, 1.4, 5.9, 0.3, 1.8),
      ing('Boiled potato', 140, 'g', 'PRODUCE', 140, 120, 2.7, 28, 0.1, 2.5),
      ing('Olive oil', 8, 'ml', 'PANTRY_STAPLES', 7.4, 65, 0, 0, 7.4, 0),
    ],
    instructionsFr: [
      'Disposez aubergines, tomates et rondelles de pomme de terre dans un plat huilé au four à 200 °C pendant 15 minutes.',
      'Ajoutez le filet de dorade au-dessus avec du thym et poursuivez 10 minutes de cuisson.',
    ],
    instructionsEn: [
      'Roast eggplant, tomatoes, and sliced potatoes with olive oil at 200 °C for 15 minutes.',
      'Place sea bream fillets on top with thyme and bake for another 10 minutes.',
    ],
  },
  {
    id: 'lib-ext-red-lentil-dahl-basmati',
    titleFr: 'Dahl de lentilles corail et riz basmati',
    titleEn: 'Red Lentil Dahl & Basmati Rice',
    descriptionFr:
      'Plat végétalien économique, crémeux et sans gluten, riche en protéines végétales et folates.',
    descriptionEn:
      'Budget-friendly gluten-free vegan red lentil dahl served over fragrant basmati rice.',
    prepMinutes: 10,
    cookMinutes: 20,
    totalServings: 2,
    budgetLevel: 'LOW',
    dietaryTags: [
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
      'balanced',
    ],
    allergens: [],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing(
        'Cooked red lentils',
        360,
        'g',
        'PANTRY_STAPLES',
        360,
        410,
        31.7,
        70.2,
        1.8,
        23.4,
      ),
      ing('Cooked white rice', 280, 'g', 'GRAINS', 280, 364, 7.6, 79, 0.8, 1.1),
      ing('Fresh tomato', 200, 'g', 'PRODUCE', 200, 36, 1.8, 7.8, 0.4, 2.4),
      ing('Baby spinach', 80, 'g', 'PRODUCE', 80, 18, 2.3, 2.9, 0.3, 1.8),
      ing('Coconut oil', 10, 'g', 'PANTRY_STAPLES', 10, 89, 0, 0, 10, 0),
    ],
    instructionsFr: [
      'Faites revenir curcuma, cumin et tomates concassées dans l’huile de coco pendant 4 minutes.',
      'Ajoutez les lentilles corail et laissez mijoter 15 minutes, incorporez les épinards et servez avec le riz.',
    ],
    instructionsEn: [
      'Cook turmeric, cumin, and diced tomatoes in coconut oil for 4 minutes.',
      'Add red lentils and simmer 15 minutes, stir in spinach, and serve with basmati rice.',
    ],
  },
  {
    id: 'lib-ext-mussels-baked-sweet-potato',
    titleFr: 'Moules marinières légères et frites de patate douce',
    titleEn: 'Steamed Mussels & Baked Sweet Potato Fries',
    descriptionFr:
      'Version sportive et ultra-riche en fer et vitamine B12 du classique moules-frites.',
    descriptionEn:
      'Athletic twist on moules-frites packed with iron, vitamin B12, and oven-baked sweet potato wedges.',
    prepMinutes: 15,
    cookMinutes: 22,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free', 'balanced'],
    allergens: ['shellfish'],
    mealSlots: ['DINNER'],
    ingredients: [
      ing('Cooked mussels', 180, 'g', 'PROTEIN', 180, 220, 35.1, 8.1, 5, 0),
      ing(
        'Baked sweet potato',
        240,
        'g',
        'PRODUCE',
        240,
        216,
        4.8,
        49.7,
        0.5,
        7.9,
      ),
      ing('Olive oil', 7, 'ml', 'PANTRY_STAPLES', 6.5, 57, 0, 0, 6.5, 0),
    ],
    instructionsFr: [
      'Coupez la patate douce en bâtonnets, enrobez d’huile d’olive et enfournez 22 minutes à 210 °C.',
      'Faites ouvrir les moules à feu vif avec échalotes, persil et ail, puis servez ensemble.',
    ],
    instructionsEn: [
      'Cut sweet potato into fries, toss with olive oil, and bake at 210 °C for 22 minutes.',
      'Steam mussels with shallots, garlic, and parsley until opened and serve hot.',
    ],
  },
  {
    id: 'lib-ext-gnocchi-spinach-mozzarella',
    titleFr: 'Gnocchi poêlés épinards, tomates et mozzarella',
    titleEn: 'Pan-Seared Gnocchi, Spinach & Mozzarella',
    descriptionFr:
      'Dîner végétarien express en 12 minutes, riche en glucides pour recharger le glycogène.',
    descriptionEn:
      '12-minute vegetarian glycogen-refill dinner with crispy pan-seared gnocchi, spinach, and mozzarella.',
    prepMinutes: 6,
    cookMinutes: 8,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['vegetarian', 'balanced'],
    allergens: ['gluten', 'dairy'],
    mealSlots: ['DINNER', 'LUNCH'],
    ingredients: [
      ing('Potato gnocchi', 200, 'g', 'GRAINS', 200, 336, 8.4, 70, 2, 4),
      ing('Fresh mozzarella', 80, 'g', 'DAIRY', 80, 203, 14.8, 1.2, 15.6, 0),
      ing('Baby spinach', 80, 'g', 'PRODUCE', 80, 18, 2.3, 2.9, 0.3, 1.8),
      ing('Fresh tomato', 120, 'g', 'PRODUCE', 120, 22, 1.1, 4.7, 0.2, 1.4),
    ],
    instructionsFr: [
      'Faites dorer les gnocchi directement à la poêle antiadhésive 6 minutes jusqu’à ce qu’ils soient croustillants.',
      'Ajoutez tomates cerises, épinards et dés de mozzarella 2 minutes hors du feu pour faire fondre le fromage.',
    ],
    instructionsEn: [
      'Pan-sear gnocchi directly in a non-stick skillet for 6 minutes until crispy.',
      'Toss in tomatoes, spinach, and cubed mozzarella off the heat until lightly melted.',
    ],
  },

  // =========================================================================
  // SNACKS (8)
  // =========================================================================
  {
    id: 'lib-ext-chocolate-protein-mug-cake',
    titleFr: 'Mug cake protéiné au chocolat express',
    titleEn: 'Express Chocolate Protein Mug Cake',
    descriptionFr:
      'Collation chaude prête en 5 minutes avec flocons d’avoine, whey, œuf et chocolat noir.',
    descriptionEn:
      '5-minute warm high-protein mug cake with oat flour, whey, egg, and dark chocolate squares.',
    prepMinutes: 5,
    cookMinutes: 2,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'balanced'],
    allergens: ['gluten', 'eggs', 'dairy'],
    mealSlots: ['SNACKS', 'BREAKFAST'],
    ingredients: [
      ing('Rolled oats', 35, 'g', 'GRAINS', 35, 133, 4.6, 23.7, 2.3, 3.5),
      ing('Whey protein isolate', 25, 'g', 'DAIRY', 25, 93, 21.3, 0.9, 0.5, 0),
      ing('Whole egg', 1, 'piece', 'PROTEIN', 50, 72, 6.3, 0.4, 4.8, 0),
      ing(
        'Dark chocolate 70%',
        15,
        'g',
        'PANTRY_STAPLES',
        15,
        90,
        1.2,
        6.9,
        6.4,
        1.6,
      ),
    ],
    instructionsFr: [
      'Mélangez l’avoine mixée, la whey, l’œuf et 3 cuillères d’eau dans un grand mug.',
      'Enfoncez les carrés de chocolat au centre et cuisez 1 min 30 au micro-ondes.',
    ],
    instructionsEn: [
      'Mix ground oats, whey, egg, and 3 tbsp water directly in a large mug.',
      'Press dark chocolate into the center and microwave for 90 seconds.',
    ],
  },
  {
    id: 'lib-ext-skyr-blueberries-almonds',
    titleFr: 'Bol skyr, myrtilles et amandes',
    titleEn: 'Skyr, Blueberries & Almonds Bowl',
    descriptionFr:
      'Collation sans cuisson riche en protéines et antioxydants, prête en 5 minutes.',
    descriptionEn:
      'Zero-cook high-protein snack pairing Icelandic skyr with blueberries and crunchy almonds.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'gluten_free', 'balanced'],
    allergens: ['dairy', 'tree_nuts'],
    mealSlots: ['SNACKS', 'BREAKFAST'],
    ingredients: [
      ing('Plain skyr', 200, 'g', 'DAIRY', 200, 126, 22, 8, 0.4, 0),
      ing('Blueberries', 80, 'g', 'PRODUCE', 80, 46, 0.6, 11.6, 0.2, 1.9),
      ing('Raw almonds', 20, 'g', 'PANTRY_STAPLES', 20, 116, 4.2, 4.3, 10, 2.5),
    ],
    instructionsFr: [
      'Versez le skyr frais dans un bol.',
      'Ajoutez les myrtilles lavées et les amandes nature concassées.',
    ],
    instructionsEn: [
      'Scoop chilled plain skyr into a bowl.',
      'Top with rinsed blueberries and whole or chopped almonds.',
    ],
  },
  {
    id: 'lib-ext-rice-cakes-almond-butter-strawberries',
    titleFr: 'Galettes de riz, purée d’amande et fraises',
    titleEn: 'Rice Cakes with Almond Butter & Strawberries',
    descriptionFr:
      'Collation pré-entraînement croquante, végétalienne et sans gluten.',
    descriptionEn:
      'Crunchy vegan gluten-free pre-workout snack with puffed rice cakes, almond butter, and strawberries.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: [
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
      'balanced',
    ],
    allergens: ['tree_nuts'],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing('Puffed rice cakes', 30, 'g', 'GRAINS', 30, 116, 2.5, 24.5, 0.8, 1.3),
      ing(
        'Almond butter',
        20,
        'g',
        'PANTRY_STAPLES',
        20,
        123,
        4.2,
        3.8,
        11.1,
        2.1,
      ),
      ing('Fresh strawberries', 100, 'g', 'PRODUCE', 100, 32, 0.7, 7.7, 0.3, 2),
    ],
    instructionsFr: [
      'Tartinez les galettes de riz complet de purée d’amande 100 %.',
      'Disposez les lamelles de fraises fraîches par-dessus et servez immédiatement.',
    ],
    instructionsEn: [
      'Spread 100% almond butter over the puffed rice cakes.',
      'Layer sliced fresh strawberries on top and enjoy right away.',
    ],
  },
  {
    id: 'lib-ext-turkey-avocado-rollups',
    titleFr: 'Roulés blanc de dinde et avocat',
    titleEn: 'Sliced Turkey & Avocado Roll-Ups',
    descriptionFr:
      'Collation salée ultra-rapide et pauvre en glucides, parfaite en sèche.',
    descriptionEn:
      'Ultra-quick low-carb savory snack rolling creamy avocado inside lean sliced turkey breast.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'gluten_free', 'dairy_free'],
    allergens: [],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing(
        'Sliced turkey breast',
        120,
        'g',
        'PROTEIN',
        120,
        125,
        25,
        1.4,
        1.9,
        0,
      ),
      ing('Avocado', 75, 'g', 'PRODUCE', 75, 120, 1.5, 6.4, 11, 5),
      ing('Cucumber', 60, 'g', 'PRODUCE', 60, 9, 0.4, 1.9, 0.1, 0.3),
    ],
    instructionsFr: [
      'Coupez l’avocat et le concombre en bâtonnets réguliers.',
      'Enroulez chaque bâtonnet dans une tranche de blanc de dinde avec un tour de moulin à poivre.',
    ],
    instructionsEn: [
      'Slice avocado and cucumber into thin sticks.',
      'Wrap each stick inside a slice of turkey breast and season with black pepper.',
    ],
  },
  {
    id: 'lib-ext-date-oat-cocoa-energy-balls',
    titleFr: 'Energy balls dattes, avoine et noisettes',
    titleEn: 'Date, Oat & Hazelnut Energy Balls',
    descriptionFr:
      'Bouchées énergétiques végétaliennes maison pour les sorties longues et l’endurance.',
    descriptionEn:
      'Homemade vegan energy bites crafted from Medjool dates, rolled oats, and hazelnuts for endurance sessions.',
    prepMinutes: 10,
    cookMinutes: 0,
    totalServings: 2,
    budgetLevel: 'LOW',
    dietaryTags: ['vegan', 'vegetarian', 'dairy_free', 'balanced'],
    allergens: ['gluten', 'tree_nuts'],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing('Medjool dates', 96, 'g', 'PRODUCE', 96, 266, 1.7, 72, 0.2, 6.4),
      ing('Rolled oats', 60, 'g', 'GRAINS', 60, 227, 7.9, 40.6, 3.9, 6.1),
      ing('Hazelnuts', 40, 'g', 'PANTRY_STAPLES', 40, 251, 6, 6.7, 24.3, 3.9),
    ],
    instructionsFr: [
      'Mixez les dattes dénoyautées, les flocons d’avoine et les noisettes jusqu’à obtenir une pâte collante.',
      'Façonnez 6 boules entre vos paumes et réfrigérez 15 minutes avant dégustation.',
    ],
    instructionsEn: [
      'Pulse pitted dates, rolled oats, and hazelnuts in a food processor until sticky.',
      'Roll into 6 bite-sized balls and chill for 15 minutes before eating.',
    ],
  },
  {
    id: 'lib-ext-cottage-cheese-pineapple-pumpkin-seeds',
    titleFr: 'Cottage cheese, ananas frais et graines de courge',
    titleEn: 'Cottage Cheese, Pineapple & Pumpkin Seeds',
    descriptionFr:
      'Collation sucrée-salée sans gluten riche en caséine, magnésium et zinc.',
    descriptionEn:
      'Gluten-free sweet-and-savory snack rich in slow-digesting protein, magnesium, and zinc.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'gluten_free', 'balanced'],
    allergens: ['dairy'],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing('Cottage cheese', 200, 'g', 'DAIRY', 200, 168, 23, 6.8, 5, 0),
      ing('Fresh pineapple', 120, 'g', 'PRODUCE', 120, 60, 0.6, 15.7, 0.1, 1.7),
      ing(
        'Pumpkin seeds',
        20,
        'g',
        'PANTRY_STAPLES',
        20,
        112,
        6,
        2.1,
        9.8,
        1.2,
      ),
    ],
    instructionsFr: [
      'Déposez le cottage cheese dans un bol et ajoutez l’ananas coupé en petits dés.',
      'Parsemez de graines de courge croquantes et dégustez bien frais.',
    ],
    instructionsEn: [
      'Spoon cottage cheese into a bowl and add diced fresh pineapple.',
      'Sprinkle crunchy pumpkin seeds on top and enjoy chilled.',
    ],
  },
  {
    id: 'lib-ext-post-workout-whey-dates-shake',
    titleFr: 'Shake récupération whey, dattes et lait',
    titleEn: 'Post-Workout Whey & Date Recovery Shake',
    descriptionFr:
      'Boisson post-séance express associant protéines rapides et glucides naturels.',
    descriptionEn:
      'Quick post-training recovery shake pairing whey isolate with natural carbs from Medjool dates.',
    prepMinutes: 5,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: ['high_protein', 'vegetarian', 'gluten_free', 'balanced'],
    allergens: ['dairy'],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing('Whey protein isolate', 30, 'g', 'DAIRY', 30, 112, 25.5, 1.1, 0.5, 0),
      ing('Medjool dates', 48, 'g', 'PRODUCE', 48, 133, 0.9, 36, 0.1, 3.2),
      ing('Semi-skimmed milk', 250, 'ml', 'DAIRY', 258, 115, 8.3, 12, 3.8, 0),
    ],
    instructionsFr: [
      'Dénoyautez les dattes et placez-les dans le blender avec le lait demi-écrémé et la whey.',
      'Mixez 30 secondes jusqu’à obtention d’un shake onctueux.',
    ],
    instructionsEn: [
      'Pit the dates and add them to a blender with semi-skimmed milk and whey isolate.',
      'Blend for 30 seconds until completely smooth.',
    ],
  },
  {
    id: 'lib-ext-hummus-veggie-crunch-box',
    titleFr: 'Bâtonnets de crudités, houmous et graines de courge',
    titleEn: 'Hummus, Veggie Sticks & Pumpkin Seeds Box',
    descriptionFr:
      'Collation végétalienne croquante sans gluten riche en fibres et bons acides gras.',
    descriptionEn:
      'Crisp gluten-free vegan snack box with classic hummus, carrot & cucumber sticks, and pumpkin seeds.',
    prepMinutes: 6,
    cookMinutes: 0,
    totalServings: 1,
    budgetLevel: 'LOW',
    dietaryTags: [
      'vegan',
      'vegetarian',
      'gluten_free',
      'dairy_free',
      'balanced',
    ],
    allergens: ['sesame'],
    mealSlots: ['SNACKS'],
    ingredients: [
      ing(
        'Classic hummus',
        80,
        'g',
        'PANTRY_STAPLES',
        80,
        176,
        5.9,
        12.4,
        11.4,
        4.2,
      ),
      ing('Fresh carrot', 120, 'g', 'PRODUCE', 120, 49, 1.1, 11.5, 0.2, 3.4),
      ing('Cucumber', 120, 'g', 'PRODUCE', 120, 18, 0.8, 3.7, 0.1, 0.6),
      ing(
        'Pumpkin seeds',
        20,
        'g',
        'PANTRY_STAPLES',
        20,
        112,
        6,
        2.1,
        9.8,
        1.2,
      ),
    ],
    instructionsFr: [
      'Taillez la carotte et le concombre en bâtonnets.',
      'Servez avec le houmous parsemé de graines de courge et de paprika.',
    ],
    instructionsEn: [
      'Cut fresh carrot and cucumber into dipping sticks.',
      'Serve alongside hummus topped with pumpkin seeds and a pinch of paprika.',
    ],
  },
];
