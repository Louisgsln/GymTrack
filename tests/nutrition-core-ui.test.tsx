import { renderedText } from './helpers/renderedText';
import React from 'react';
import { Image } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr as baseFr, en as baseEn } from '../src/i18n/messages';
import { barcodeCameraFr } from '../src/i18n/barcodeCamera';
import {
  nutritionCoreEn,
  nutritionCoreFr,
  tNutrition,
} from '../src/i18n/nutritionCore';
import { QuickAdd } from '../src/features/nutrition/QuickAdd';
import { FoodDetails } from '../src/features/nutrition/FoodDetails';
import { FoodCreator } from '../src/features/nutrition/FoodCreator';
import { FoodSearch } from '../src/features/nutrition/FoodSearch';
import { DiaryView } from '../src/features/nutrition/DiaryView';
import { NutritionSummary } from '../src/components/NutritionSummary';
import { Icon } from '../src/components/Icon';
import type {
  CanonicalFoodItem,
  DiaryEntry,
  MealSlot,
} from '../src/types/nutrition';

vi.mock('react-native', async () => ({
  ...(await import('./helpers/nativeSwipe')),
  ActivityIndicator: 'ActivityIndicator',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StatusBar: 'StatusBar',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const nutritionSummary = () =>
  renderedText(root!.root.findByProps({ testID: 'food-nutrition-summary' }));

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T12:00:00.000Z';

const MEAL_SLOTS: MealSlot[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'BREAKFAST',
    label: 'Petit-déjeuner',
    position: 0,
    isDefault: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'LUNCH',
    label: 'Déjeuner',
    position: 1,
    isDefault: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'DINNER',
    label: 'Dîner',
    position: 2,
    isDefault: true,
  },
];

const SAMPLE_FOOD: CanonicalFoodItem = {
  id: 'food-oats-1',
  externalId: 'ext-oats-1',
  provider: 'INTERNAL',
  barcode: '3017620422003',
  name: 'Flocons d’avoine',
  brand: 'GymTrack Pantry',
  baseQuantity: 100,
  baseUnit: 'g',
  nutrients: {
    energy_kcal: { value: 380, unit: 'kcal' },
    protein: { value: 14, unit: 'g' },
    carbohydrates: { value: 60, unit: 'g' },
    fat: { value: 7, unit: 'g' },
    fiber: { value: 10, unit: 'g' },
    iron: { value: 4.2, unit: 'mg' },
  },
  servings: [
    {
      id: 'srv-50g',
      label: '1 bol (50 g)',
      unit: 'serving',
      amount: 1,
      gramWeight: 50,
      isDefault: true,
    },
    {
      id: 'srv-100g',
      label: '100 g',
      unit: 'g',
      amount: 100,
      gramWeight: 100,
    },
  ],
  qualityScore: 92,
  qualityLabel: 'VERIFIED',
  verifiedSource: true,
  createdAt: NOW,
  updatedAt: NOW,
};

const SECOND_FOOD: CanonicalFoodItem = {
  ...SAMPLE_FOOD,
  id: 'food-chicken-2',
  externalId: 'ext-chicken-2',
  barcode: undefined,
  name: 'Blanc de poulet',
  brand: undefined,
  nutrients: {
    energy_kcal: { value: 165, unit: 'kcal' },
    protein: { value: 31, unit: 'g' },
    carbohydrates: { value: 0, unit: 'g' },
    fat: { value: 3.6, unit: 'g' },
  },
  servings: [
    {
      id: 'srv-100g',
      label: '100 g',
      unit: 'g',
      amount: 100,
      gramWeight: 100,
      isDefault: true,
    },
  ],
  qualityLabel: 'TRUSTED',
};

const SAMPLE_ENTRIES: DiaryEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-15',
    meal: 'Petit-déjeuner',
    mealSlotId: MEAL_SLOTS[0]!.id,
    name: 'Flocons d’avoine',
    grams: 50,
    servingDescription: '1 × 1 bol (50 g)',
    source: 'PROVIDER',
    foodId: SAMPLE_FOOD.id,
    nutrients: {
      energy_kcal: { value: 190, unit: 'kcal' },
      protein: { value: 7, unit: 'g' },
      carbohydrates: { value: 30, unit: 'g' },
      fat: { value: 3.5, unit: 'g' },
      fiber: { value: 5, unit: 'g' },
    },
    loggedAt: '2026-09-15T08:15:00.000Z',
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-15',
    meal: 'Déjeuner',
    mealSlotId: MEAL_SLOTS[1]!.id,
    name: 'Blanc de poulet',
    grams: 150,
    servingDescription: '150 g',
    source: 'PROVIDER',
    foodId: SECOND_FOOD.id,
    nutrients: {
      energy_kcal: { value: 247.5, unit: 'kcal' },
      protein: { value: 46.5, unit: 'g' },
      carbohydrates: { value: 0, unit: 'g' },
      fat: { value: 5.4, unit: 'g' },
    },
    loggedAt: '2026-09-15T12:45:00.000Z',
    deletedAt: null,
  },
];

describe('nutritionCore i18n parity & collision safety', () => {
  it('has 100% identical FR/EN keys, is integrated into messages.ts, and interpolates params', () => {
    const frKeys = Object.keys(
      nutritionCoreFr,
    ).sort() as (keyof typeof nutritionCoreFr)[];
    const enKeys = Object.keys(nutritionCoreEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(80);
    for (const key of frKeys) {
      expect(key.startsWith('nutrition.')).toBe(true);
      expect(baseFr[key]).toBe(nutritionCoreFr[key]);
      expect(baseEn[key]).toBe(nutritionCoreEn[key]);
    }
    expect(
      tNutrition('fr', 'nutrition.search.barcodeNotFound', {
        barcode: '123456',
      }),
    ).toContain('123456');
    expect(
      tNutrition('en', 'nutrition.diary.bulkSelectedCount', { count: 3 }),
    ).toBe('3 selected');
  });
});

describe('QuickAdd UI', () => {
  it('validates negative/NaN numbers, accepts comma decimals, submits fiber & sugar alcohols and guards double taps', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onSubmit = vi.fn().mockImplementationOnce(() => gate);

    await mount(
      <QuickAdd
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        initialMealSlotId={MEAL_SLOTS[1]!.id}
        locale="fr"
        onSubmit={onSubmit}
      />,
    );

    // Reject empty submission
    await tap(nutritionCoreFr['nutrition.quickAdd.submit']);
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.quickAdd.validationEmpty'],
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Reject negative / NaN values
    await typeText(nutritionCoreFr['nutrition.calories'], '-120');
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.quickAdd.validationInvalidNumber'],
    );
    await tap(nutritionCoreFr['nutrition.quickAdd.submit']);
    expect(onSubmit).not.toHaveBeenCalled();

    await typeText(nutritionCoreFr['nutrition.calories'], 'abc');
    await tap(nutritionCoreFr['nutrition.quickAdd.submit']);
    expect(onSubmit).not.toHaveBeenCalled();

    // Fill valid values with comma decimals including fiber and sugar alcohols
    await tap(MEAL_SLOTS[2]!.label);
    await typeText(
      nutritionCoreFr['nutrition.quickAdd.label'],
      'Barre protéinée',
    );
    await typeText(nutritionCoreFr['nutrition.calories'], '215,5');
    await typeText(nutritionCoreFr['nutrition.protein'], '20.5');
    await typeText(nutritionCoreFr['nutrition.carbs'], '18');
    await typeText(nutritionCoreFr['nutrition.fat'], '7,2');
    await typeText(nutritionCoreFr['nutrition.fiber'], '6,5');
    await typeText(nutritionCoreFr['nutrition.sugarAlcohols'], '4.5');
    await typeText(nutritionCoreFr['nutrition.quickAdd.note'], 'Après séance');

    // Double tap guard during pending submit
    const submitBtn = findButton(nutritionCoreFr['nutrition.quickAdd.submit'])!;
    await act(async () => {
      void submitBtn.props.onPress();
      void submitBtn.props.onPress();
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      findButton(nutritionCoreFr['nutrition.saving'])?.props.disabled,
    ).toBe(true);

    await act(async () => {
      release();
      await gate;
    });

    expect(onSubmit).toHaveBeenCalledWith({
      diaryDate: '2026-09-15',
      mealSlotId: MEAL_SLOTS[2]!.id,
      meal: MEAL_SLOTS[2]!.label,
      name: 'Barre protéinée',
      note: 'Après séance',
      nutrients: {
        energy_kcal: { value: 215.5, unit: 'kcal' },
        protein: { value: 20.5, unit: 'g' },
        carbohydrates: { value: 18, unit: 'g' },
        fat: { value: 7.2, unit: 'g' },
        fiber: { value: 6.5, unit: 'g' },
        sugar_alcohols: { value: 4.5, unit: 'g' },
      },
    });
  });

  it('shows localized error banner when submit fails', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('DB_FAIL'));
    await mount(
      <QuickAdd
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        locale="en"
        onSubmit={onSubmit}
      />,
    );
    await typeText(nutritionCoreEn['nutrition.calories'], '300');
    await tap(nutritionCoreEn['nutrition.quickAdd.submit']);
    expect(allText()).toContain(nutritionCoreEn['nutrition.errorGeneric']);
  });
});

describe('FoodDetails UI', () => {
  it('uses the weight of the reference serving when changing a menu item to grams', async () => {
    const onLog = vi.fn();
    const bowl: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      baseUnit: 'serving',
      baseQuantity: 1,
      servings: [
        {
          id: 'bowl',
          label: '1 bol',
          unit: 'serving',
          amount: 1,
          gramWeight: 200,
        },
      ],
    };
    await mount(
      <FoodDetails food={bowl} diaryDate="2026-09-15" onLog={onLog} />,
    );
    await tap(
      tNutrition('fr', 'nutrition.details.customOption', { unit: 'g' }),
    );
    expect(nutritionSummary()).toContain('380 kcal');
    await typeText(
      tNutrition('fr', 'nutrition.details.customAmount', { unit: 'g' }),
      '50',
    );
    expect(nutritionSummary()).toContain('95 kcal');
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLog).toHaveBeenCalledWith(
      expect.objectContaining({ grams: 50, servingId: null }),
    );
  });

  it('does not offer a gram conversion if a serving has no reference weight', async () => {
    const portion: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      baseUnit: 'serving',
      baseQuantity: 1,
      servings: [{ id: 'piece', label: '1 pièce', unit: 'serving', amount: 1 }],
    };
    await mount(
      <FoodDetails food={portion} diaryDate="2026-09-15" onLog={vi.fn()} />,
    );
    expect(
      findButton(
        tNutrition('fr', 'nutrition.details.customOption', { unit: 'g' }),
      ),
    ).toBeUndefined();
    await tap('0,5×');
    expect(nutritionSummary()).toContain('190 kcal');
  });

  it('closes meal and nutrient details when leaving the page without resetting portions', async () => {
    const details = (isFocused: boolean) => (
      <FoodDetails
        isFocused={isFocused}
        food={SAMPLE_FOOD}
        diaryDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        onLog={vi.fn()}
      />
    );
    const showMicros = tNutrition('fr', 'nutrition.details.microsToggleShow', {
      count: 11,
    });
    await mount(details(true));
    await tap('1,5×');
    await tap('Choisir le repas');
    await tap(showMicros);
    expect(
      findButton('Choisir le repas')?.props.accessibilityState.expanded,
    ).toBe(true);
    expect(
      findButton(nutritionCoreFr['nutrition.details.microsToggleHide']),
    ).toBeDefined();
    await act(async () => root!.update(details(false)));
    await act(async () => root!.update(details(true)));
    expect(
      findButton('Choisir le repas')?.props.accessibilityState.expanded,
    ).toBe(false);
    expect(findButton(showMicros)?.props.accessibilityState.expanded).toBe(
      false,
    );
    expect(nutritionSummary()).toContain('285 kcal');
  });

  it('steps by half a portion, leaves smaller typed amounts intact and logs the chosen meal', async () => {
    const onLog = vi.fn();
    const lunch = MEAL_SLOTS[1]!;
    const dinner = MEAL_SLOTS[2]!;
    await mount(
      <FoodDetails
        food={SAMPLE_FOOD}
        diaryDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        initialMealSlotId={lunch.id}
        onLog={onLog}
      />,
    );

    expect(allText()).toContain(lunch.label);
    expect(findButton(dinner.label)).toBeUndefined();
    expect(nutritionSummary()).toContain('190 kcal');
    await tap('Augmenter la quantité');
    expect(nutritionSummary()).toContain('285 kcal');
    expect(nutritionSummary()).toContain('10,5 g');
    await tap('Diminuer la quantité');
    await tap('Diminuer la quantité');
    expect(nutritionSummary()).toContain('95 kcal');
    expect(findButton('Diminuer la quantité')?.props.disabled).toBe(true);

    await typeText(nutritionCoreFr['nutrition.details.quantity'], '0,25');
    expect(findButton('Diminuer la quantité')?.props.disabled).toBe(true);
    await tap('Choisir le repas');
    expect(
      findButton('Choisir le repas')?.props.accessibilityState.expanded,
    ).toBe(true);
    await tap(dinner.label);
    expect(
      findButton('Choisir le repas')?.props.accessibilityState.expanded,
    ).toBe(false);
    expect(findButton(lunch.label)).toBeUndefined();
    expect(allText()).toContain(dinner.label);
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLog).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        mealSlotId: dinner.id,
        meal: dinner.label,
        servingId: 'srv-50g',
        servings: 0.25,
        grams: 12.5,
        logDates: ['2026-09-15'],
      }),
    );
  });

  it('scales a custom volume in ml and distinguishes missing macros from measured zeroes', async () => {
    const drink: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      name: 'Jus de pomme',
      baseUnit: 'ml',
      nutrients: {
        energy_kcal: { value: 44, unit: 'kcal' },
        carbohydrates: { value: 11, unit: 'g' },
        fat: { value: 0, unit: 'g' },
      },
      servings: [
        {
          id: 'glass',
          label: '1 verre (200 ml)',
          unit: 'serving',
          amount: 1,
          mlVolume: 200,
          isDefault: true,
        },
      ],
    };
    const onLog = vi.fn();
    await mount(
      <FoodDetails food={drink} diaryDate="2026-09-15" onLog={onLog} />,
    );
    expect(nutritionSummary()).toContain('88 kcal');
    expect(nutritionSummary()).toContain(nutritionCoreFr['nutrition.dash']);
    expect(nutritionSummary()).toContain('0 g');
    await tap(
      tNutrition('fr', 'nutrition.details.customOption', { unit: 'ml' }),
    );
    await typeText(
      tNutrition('fr', 'nutrition.details.customAmount', { unit: 'ml' }),
      '250',
    );
    await tap('0,5×');
    expect(nutritionSummary()).toContain('55 kcal');
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLog).toHaveBeenCalledTimes(1);
    const logged = onLog.mock.calls[0]![0];
    expect(logged.grams).toBeNull();
    expect(logged.ml).toBe(125);
    expect(logged.servingId).toBeNull();
    expect(logged.servingDescription).toBe('125 ml');
    expect(logged.nutrients.energy_kcal).toEqual({ value: 55, unit: 'kcal' });
    expect(logged.nutrients.protein).toBeUndefined();
    expect(logged.nutrients.fat).toEqual({ value: 0, unit: 'g' });
  });

  it('ends the food page at the micronutrient accordion while keeping the brand and quality visible', async () => {
    const food: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      provider: 'OPEN_FOOD_FACTS',
      name: 'Original',
      brand: 'Pringles',
      barcode: '5053990156009',
      qualityLabel: 'COMMUNITY',
      verifiedSource: false,
    };
    const onLog = vi.fn();
    await mount(
      <FoodDetails food={food} diaryDate="2026-09-15" onLog={onLog} />,
    );
    const checkFooter = () => {
      const text = allText();
      expect(text).toContain(nutritionCoreFr['nutrition.details.micros']);
      expect(text).not.toContain('Plus d’options');
      expect(findButton('Plus d’options')).toBeUndefined();
      expect(text).not.toContain(food.barcode);
      expect(text).not.toContain('Open Food Facts');
      expect(text).not.toContain('ODbL');
    };
    expect(allText()).toContain('Pringles');
    expect(allText()).toContain(nutritionCoreFr['nutrition.quality.COMMUNITY']);
    checkFooter();
    await tap(
      tNutrition('fr', 'nutrition.details.microsToggleShow', { count: 11 }),
    );
    checkFooter();
    await tap(nutritionCoreFr['nutrition.details.microsToggleHide']);
    checkFooter();
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLog).toHaveBeenCalledWith(
      expect.objectContaining({ food, logDates: ['2026-09-15'] }),
    );
  });

  it('recalculates fractional servings live, preserves unknown micros as dash, toggles favorite and logs the selected day', async () => {
    const onToggleFavorite = vi.fn();
    const onLog = vi.fn();

    await mount(
      <FoodDetails
        food={SAMPLE_FOOD}
        diaryDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        initialMealSlotId={MEAL_SLOTS[0]!.id}
        isFavorite={false}
        qualityWarnings={['Vérifiez le poids cuit vs cru']}
        locale="fr"
        onToggleFavorite={onToggleFavorite}
        onLog={onLog}
      />,
    );

    // The nutrition summary is based on the default 50 g portion.
    expect(allText()).toContain(nutritionCoreFr['nutrition.quality.VERIFIED']);
    expect(allText()).toContain('Vérifiez le poids cuit vs cru');
    expect(nutritionSummary()).toContain('190 kcal');
    expect(nutritionSummary()).toContain('7 g');
    expect(findButton('Enregistrer sur plusieurs jours')).toBeUndefined();
    expect(findField('Note (facultatif)')).toBeUndefined();
    expect(findButton('Signaler une erreur')).toBeUndefined();
    // Micronutrients accordion is collapsed by default so CTA is immediately accessible
    const initialText = allText();
    expect(initialText).toContain(nutritionCoreFr['nutrition.details.log']);
    expect(
      initialText.indexOf(nutritionCoreFr['nutrition.details.log']),
    ).toBeLessThan(
      initialText.indexOf(nutritionCoreFr['nutrition.details.micros']),
    );
    expect(initialText).not.toContain(
      `${nutritionCoreFr['nutrition.dash']} (${nutritionCoreFr['nutrition.unknownValue']})`,
    );

    // Expand micronutrients accordion -> unknown micronutrient (vitamin D) shows dash/not provided, never 0
    await tap(
      tNutrition('fr', 'nutrition.details.microsToggleShow', { count: 11 }),
    );
    expect(allText()).toContain(
      `${nutritionCoreFr['nutrition.dash']} (${nutritionCoreFr['nutrition.unknownValue']})`,
    );

    // Favorite toggle
    await tap(nutritionCoreFr['nutrition.details.favoriteAdd']);
    expect(onToggleFavorite).toHaveBeenCalledWith(SAMPLE_FOOD);

    // Quick fraction 1.5x on 50g serving => 75g => 285 kcal, 10.5g protein
    await tap('1,5×');
    expect(nutritionSummary()).toContain('285 kcal');
    expect(nutritionSummary()).toContain('10,5 g');

    // Fractional input 0.25 on 100g serving => 25g => 95 kcal
    await tap('100 g');
    await typeText(nutritionCoreFr['nutrition.details.quantity'], '0,25');
    expect(nutritionSummary()).toContain('95 kcal');

    // Custom gram option: 150 g * 1x => 570 kcal
    await tap(
      tNutrition('fr', 'nutrition.details.customOption', { unit: 'g' }),
    );
    await tap('1×');
    await typeText(
      tNutrition('fr', 'nutrition.details.customAmount', { unit: 'g' }),
      '150',
    );
    expect(nutritionSummary()).toContain('570 kcal');

    // Log a quarter of the standard portion on the selected diary date.
    await tap('100 g');
    await typeText(nutritionCoreFr['nutrition.details.quantity'], '0,25');

    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLog).toHaveBeenCalledTimes(1);
    const logged = onLog.mock.calls[0]![0];
    expect(logged.logDates).toEqual(['2026-09-15']);
    expect(logged.grams).toBe(25);
    expect(logged.nutrients.energy_kcal).toEqual({ value: 95, unit: 'kcal' });
    expect(logged.nutrients.vitamin_d).toBeUndefined();
    expect(logged.note).toBeUndefined();
  });

  it('translates all extra micronutrients via nutrientLabelKey (no raw snake_case)', async () => {
    const richFood: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      nutrients: {
        ...SAMPLE_FOOD.nutrients,
        vitamin_b12: { value: 2.4, unit: 'µg' },
        monounsaturated_fat: { value: 3.1, unit: 'g' },
        cholesterol: { value: 45, unit: 'mg' },
      },
    };

    await mount(
      <FoodDetails
        food={richFood}
        diaryDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        locale="fr"
        onLog={vi.fn()}
      />,
    );

    await tap(
      tNutrition('fr', 'nutrition.details.microsToggleShow', { count: 14 }),
    );
    const text = allText();
    expect(text).toContain('Vitamine B12');
    expect(text).toContain('Acides gras mono-insaturés');
    expect(text).toContain('Cholestérol');
    expect(text).not.toContain('vitamin_b12');
    expect(text).not.toContain('monounsaturated_fat');
    expect(text).not.toContain('cholesterol');
  });
});

describe('FoodCreator UI', () => {
  it('shows private-by-default badge, validates required & numeric fields, and submits custom food with custom serving', async () => {
    const onSubmit = vi.fn();

    await mount(
      <FoodCreator
        initialBarcode="3560070123456"
        locale="en"
        onSubmit={onSubmit}
      />,
    );

    expect(allText()).toContain(
      nutritionCoreEn['nutrition.creator.privateBadge'],
    );
    expect(
      findField(nutritionCoreEn['nutrition.creator.barcode'])?.props.value,
    ).toBe('3560070123456');

    // Missing name rejected
    await tap(nutritionCoreEn['nutrition.creator.submitCreate']);
    expect(allText()).toContain(
      nutritionCoreEn['nutrition.creator.validationName'],
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Invalid serving (label without weight) rejected
    await typeText(
      nutritionCoreEn['nutrition.creator.name'],
      'Homemade Granola',
    );
    await typeText(nutritionCoreEn['nutrition.calories'], '450');
    await typeText(nutritionCoreEn['nutrition.protein'], '12.5');
    await typeText(nutritionCoreEn['nutrition.carbs'], '58');
    await typeText(nutritionCoreEn['nutrition.fat'], '18');
    await typeText(nutritionCoreEn['nutrition.fiber'], '8');
    await typeText(nutritionCoreEn['nutrition.sugars'], '14');
    await typeText(nutritionCoreEn['nutrition.saturatedFat'], '3.2');
    await typeText(nutritionCoreEn['nutrition.sodium'], '110');
    await typeText(nutritionCoreEn['nutrition.sugarAlcohols'], '0');
    await typeText(
      nutritionCoreEn['nutrition.creator.servingLabel'],
      '1 scoop',
    );

    await tap(nutritionCoreEn['nutrition.creator.submitCreate']);
    expect(allText()).toContain(
      nutritionCoreEn['nutrition.creator.validationServing'],
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Complete custom serving and submit
    await typeText(nutritionCoreEn['nutrition.creator.servingGrams'], '40');
    await tap(nutritionCoreEn['nutrition.creator.submitCreate']);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const submitted = onSubmit.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      name: 'Homemade Granola',
      barcode: '3560070123456',
      baseQuantity: 100,
      baseUnit: 'g',
      visibility: 'PRIVATE',
    });
    expect(submitted.nutrients.fiber).toEqual({ value: 8, unit: 'g' });
    expect(submitted.nutrients.sodium).toEqual({ value: 110, unit: 'mg' });
    expect(submitted.servings[0]).toMatchObject({
      label: '1 scoop',
      gramWeight: 40,
      isDefault: true,
    });
  });
});

describe('FoodSearch UI', () => {
  const mixedResults: CanonicalFoodItem[] = [
    { ...SAMPLE_FOOD, id: 'internal:ciqual-1234' },
    { ...SECOND_FOOD, provider: 'OPEN_FOOD_FACTS' },
  ];
  const loaders = () =>
    root!.root.findAllByProps({ testID: 'food-search-loading' });
  const expectLoading = () => {
    expect(loaders()).toHaveLength(1);
    expect(loaders()[0]!.props).toMatchObject({
      accessibilityRole: 'progressbar',
      accessibilityState: { busy: true },
    });
    const text = allText();
    expect(text).not.toContain(nutritionCoreFr['nutrition.search.empty']);
    expect(text).not.toMatch(/Anses|Ciqual|Open Food Facts|ODbL/i);
    expect(
      findButton(nutritionCoreFr['nutrition.search.loadMore']),
    ).toBeUndefined();
  };
  const expectMixedResults = () => {
    const text = allText();
    expect(text).toContain(SAMPLE_FOOD.name);
    expect(text).toContain(SECOND_FOOD.name);
    expect(text).not.toMatch(/Anses|Ciqual|Open Food Facts|ODbL/i);
  };

  it('opens Scan IA separately from barcode scanning and localizes the shortcut', async () => {
    const props = {
      results: mixedResults,
      onSelectFood: vi.fn(),
      onBarcodeLookup: vi.fn(),
    };
    const onOpenSmartLog = vi.fn();
    await mount(<FoodSearch {...props} />);
    expect(findButton('Scan IA')).toBeUndefined();
    await act(async () => {
      root!.update(<FoodSearch {...props} onOpenSmartLog={onOpenSmartLog} />);
    });
    expect(
      findButton(barcodeCameraFr['barcodeCamera.openScanner']),
    ).toBeDefined();
    expect(findButton('Scan IA')?.props.testID).toBe('food-search-smart-log');
    await tap('Scan IA');
    expect(onOpenSmartLog).toHaveBeenCalledOnce();
    expect(props.onBarcodeLookup).not.toHaveBeenCalled();
    expect(props.onSelectFood).not.toHaveBeenCalled();
    await act(async () => {
      root!.update(
        <FoodSearch {...props} locale="en" onOpenSmartLog={onOpenSmartLog} />,
      );
    });
    expect(findButton('AI Scan')?.props.testID).toBe('food-search-smart-log');
    expect(findButton('Scan IA')).toBeUndefined();
  });

  it('replaces initial loading with food results and no provider footer', async () => {
    const props = { onSelectFood: vi.fn(), onLoadMore: vi.fn(), hasMore: true };
    await mount(<FoodSearch {...props} loading results={[]} />);
    expectLoading();
    await act(async () => {
      root!.update(<FoodSearch {...props} results={mixedResults} />);
    });
    expect(loaders()).toHaveLength(0);
    expectMixedResults();
    await tap(nutritionCoreFr['nutrition.search.loadMore']);
    expect(props.onLoadMore).toHaveBeenCalledOnce();
  });

  it.each([
    { mode: 'online search', state: { loading: true, expanding: true } },
    { mode: 'pagination', state: { loadingMore: true } },
  ])(
    'keeps existing food rows during $mode and hides progress on other tabs',
    async ({ state }) => {
      await mount(
        <FoodSearch
          {...state}
          initialQuery="avoine"
          results={mixedResults}
          recentFoods={[SECOND_FOOD]}
          hasMore
          onExpandSearch={vi.fn()}
          onLoadMore={vi.fn()}
          onSelectFood={vi.fn()}
        />,
      );
      expectLoading();
      expectMixedResults();
      await tap(nutritionCoreFr['nutrition.search.tab.RECENT']);
      expect(loaders()).toHaveLength(0);
      expect(allText()).toContain(SECOND_FOOD.name);
      expect(allText()).not.toContain(SAMPLE_FOOD.name);
    },
  );

  it('keeps Essential as the only view and shows calories and macros for the exact portion added', async () => {
    const onExpandSearch = vi.fn();
    const onQuickLog = vi.fn();
    const onSearch = vi.fn();
    await mount(
      <FoodSearch
        results={[SAMPLE_FOOD]}
        mealName="Petit-déjeuner"
        debounceMs={0}
        onExpandSearch={onExpandSearch}
        onSearch={onSearch}
        onSelectFood={vi.fn()}
        onQuickLog={onQuickLog}
      />,
    );
    const label = nutritionCoreFr['nutrition.search.placeholder'];
    const query = '  GymTrack avoIne ';
    await typeText(label, query);
    expect(onSearch).toHaveBeenLastCalledWith(query.trim());
    expect(onExpandSearch).not.toHaveBeenCalled();
    expect(findField(label)?.props.autoCorrect).toBe(true);
    expect(allText()).toContain('Petit-déjeuner');
    expect(findButton('Affichage')).toBeUndefined();
    expect(root!.root.findAllByProps({ testID: 'food-layout' })).toHaveLength(
      0,
    );
    const row = renderedText(
      root!.root.findByProps({ testID: 'food-row-list' }),
    );
    expect(row).toContain('190 kcal');
    expect(row).toContain('1 bol (50 g)');
    expect(row).toContain('P 7 g');
    expect(row).toContain('G 30 g');
    expect(row).toContain('L 3,5 g');
    expect(findField(label)?.props.value).toBe(query);
    await tap('Rechercher en ligne');
    expect(onExpandSearch).toHaveBeenCalledExactlyOnceWith(query.trim());
    expect(findField(label)?.props.value).toBe(query);
    await tap(
      `${nutritionCoreFr['nutrition.search.quickLogLabel']} · ${SAMPLE_FOOD.name}`,
    );
    expect(onQuickLog).toHaveBeenCalledWith(SAMPLE_FOOD);
  });

  it('does not send partial words to remote providers or overwrite an explicit submission with a stale debounce', async () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const onExpandSearch = vi.fn();
    await mount(
      <FoodSearch
        results={[]}
        onSelectFood={vi.fn()}
        onSearch={onSearch}
        onExpandSearch={onExpandSearch}
      />,
    );
    const label = nutritionCoreFr['nutrition.search.placeholder'];
    await typeText(label, 'sk');
    await typeText(label, 'skyr');
    await act(async () => {
      findField(label)?.props.onSubmitEditing();
      vi.advanceTimersByTime(600);
    });
    expect(onSearch).not.toHaveBeenCalled();
    expect(onExpandSearch).toHaveBeenCalledExactlyOnceWith('skyr');
    expect(findField(label)?.props.value).toBe('skyr');
  });

  it('supports tabs, debounced search, offline banner, quick log, and manual barcode lookup with not-found create CTA', async () => {
    const onSearch = vi.fn();
    const onSelectFood = vi.fn();
    const onQuickLog = vi.fn();
    const onCreateFood = vi.fn();
    const onLoadMore = vi.fn();
    const onBarcodeLookup = vi.fn().mockResolvedValueOnce(null);

    await mount(
      <FoodSearch
        results={[SAMPLE_FOOD]}
        recentFoods={[SECOND_FOOD]}
        frequentFoods={[SAMPLE_FOOD]}
        favoriteFoods={[SAMPLE_FOOD]}
        myFoods={[SECOND_FOOD]}
        favoriteIds={[SAMPLE_FOOD.id]}
        providerStatus="OFFLINE"
        hasMore
        debounceMs={0}
        locale="fr"
        onSearch={onSearch}
        onSelectFood={onSelectFood}
        onQuickLog={onQuickLog}
        onCreateFood={onCreateFood}
        onBarcodeLookup={onBarcodeLookup}
        onLoadMore={onLoadMore}
      />,
    );

    // Honest offline banner visible
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.search.providerOffline'],
    );

    // Keep suggestions visible until the user taps the search field.
    expect(
      findField(nutritionCoreFr['nutrition.search.placeholder'])?.props
        .autoFocus,
    ).toBe(false);
    await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'avoine');
    expect(onSearch).toHaveBeenCalledWith('avoine');
    await tap(nutritionCoreFr['nutrition.search.clear']);
    expect(onSearch).toHaveBeenCalledWith('');

    // One-tap + Quick Log button (§55)
    await tap(
      `${nutritionCoreFr['nutrition.search.quickLogLabel']} · ${SAMPLE_FOOD.name}`,
    );
    expect(onQuickLog).toHaveBeenCalledWith(SAMPLE_FOOD);

    // Load more pagination
    await tap(nutritionCoreFr['nutrition.search.loadMore']);
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    // Switch mode tabs: RECENT, FREQUENT, FAVORITES, MY_FOODS
    await tap(nutritionCoreFr['nutrition.search.tab.RECENT']);
    expect(allText()).toContain(SECOND_FOOD.name);
    await tap(nutritionCoreFr['nutrition.search.tab.FAVORITES']);
    expect(allText()).toContain(SAMPLE_FOOD.name);
    await tap(nutritionCoreFr['nutrition.search.tab.MY_FOODS']);
    expect(allText()).toContain(SECOND_FOOD.name);

    // The single search field also accepts a barcode.
    expect(
      findField(nutritionCoreFr['nutrition.search.barcodeLabel']),
    ).toBeUndefined();
    await typeText(
      nutritionCoreFr['nutrition.search.placeholder'],
      '9999999999999',
    );
    await tap(nutritionCoreFr['nutrition.search.barcodeSubmit']);
    expect(onBarcodeLookup).toHaveBeenCalledWith('9999999999999');
    expect(allText()).toContain(
      tNutrition('fr', 'nutrition.search.barcodeNotFound', {
        barcode: '9999999999999',
      }),
    );
    await tap(nutritionCoreFr['nutrition.search.barcodeCreateCta']);
    expect(onCreateFood).toHaveBeenCalledWith('9999999999999');
  });

  it('debounces search queries, shows config-required banner, and opens food on barcode hit', async () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const onSelectFood = vi.fn();
    const onBarcodeLookup = vi.fn().mockResolvedValueOnce(SAMPLE_FOOD);

    await mount(
      <FoodSearch
        results={[]}
        providerStatus="CONFIG_REQUIRED"
        debounceMs={200}
        locale="en"
        onSearch={onSearch}
        onSelectFood={onSelectFood}
        onBarcodeLookup={onBarcodeLookup}
      />,
    );

    expect(allText()).toContain(
      nutritionCoreEn['nutrition.search.providerConfigRequired'],
    );

    await typeText(nutritionCoreEn['nutrition.search.placeholder'], 'oats');
    expect(onSearch).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(onSearch).toHaveBeenCalledWith('oats');

    await typeText(
      nutritionCoreEn['nutrition.search.placeholder'],
      '3017620422003',
    );
    await tap(nutritionCoreEn['nutrition.search.barcodeSubmit']);
    expect(onSelectFood).toHaveBeenCalledWith(SAMPLE_FOOD);
  });
});

describe('DiaryView UI', () => {
  async function longPressEntry(entry: DiaryEntry) {
    const row = root!.root.findByProps({ testID: `diary-entry-${entry.id}` });
    const button = row.find(
      (node) => String(node.type) === 'Pressable' && !!node.props.onLongPress,
    );
    expect(button.props.disabled).not.toBe(true);
    await act(async () => {
      button.props.onLongPress();
    });
    expect(
      row.find((node) => node.props.accessibilityRole === 'checkbox').props
        .accessibilityState.checked,
    ).toBe(true);
  }

  it('lists each food once inside its meal, with its own energy and macros and no second summary', async () => {
    const almonds: DiaryEntry = {
      ...SAMPLE_ENTRIES[0]!,
      id: '00000000-0000-4000-8000-000000000203',
      name: 'Amandes nature',
      grams: 30,
      servingDescription: '30 g',
      nutrients: {
        energy_kcal: { value: 173.7, unit: 'kcal' },
        protein: { value: 6.4, unit: 'g' },
        carbohydrates: { value: 6.5, unit: 'g' },
        fat: { value: 15, unit: 'g' },
      },
    };
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[...SAMPLE_ENTRIES, almonds]}
        onChangeDate={vi.fn()}
        onEditEntry={vi.fn()}
      />,
    );

    expect(allText()).toContain('Mes repas');
    expect(allText()).not.toContain('Résumé du jour');
    await tap('Petit-déjeuner');
    await tap('Déjeuner');
    for (const slot of MEAL_SLOTS) {
      expect(
        nodes('Text').filter((n) => renderedText(n) === slot.label),
      ).toHaveLength(1);
      const meal = root!.root.findByProps({ testID: `diary-meal-${slot.id}` });
      for (const food of [...SAMPLE_ENTRIES, almonds]) {
        expect(
          meal.findAllByProps({ testID: `diary-entry-${food.id}` }),
        ).toHaveLength(food.mealSlotId === slot.id ? 1 : 0);
      }
    }

    const row = root!.root.findByProps({ testID: `diary-entry-${almonds.id}` });
    expect(renderedText(row).replace(/\s/g, '')).toMatch(
      /Amandesnature174kcal.*P6,4gG6,5gL15g/,
    );
    expect(
      findButton('Options · Amandes nature')?.props.accessibilityValue.text,
    ).toContain('Protéines 6,4 g, Glucides 6,5 g, Lipides 15 g');
    expect(findButton('Petit-déjeuner')?.props.accessibilityValue.text).toBe(
      '364 kcal',
    );
  });

  it('folds meals independently while keeping totals and meal actions available', async () => {
    const copyYesterday = vi.fn();
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        onChangeDate={vi.fn()}
        onCopyFromYesterday={copyYesterday}
      />,
    );

    const checkMeals = (breakfast: boolean, lunch: boolean) => {
      expect(allText()).toContain('438 kcal');
      for (const [index, expanded] of [breakfast, lunch].entries()) {
        const slot = MEAL_SLOTS[index]!;
        const title = findButton(slot.label);
        expect(title?.props.testID).toBe(`meal-toggle-${slot.id}`);
        expect(title?.props.accessibilityState.expanded).toBe(expanded);
        expect(title?.props.accessibilityValue.text).toBe(
          index === 0 ? '190 kcal' : '248 kcal',
        );
        expect(allText().includes(SAMPLE_ENTRIES[index]!.name)).toBe(expanded);
      }
    };

    checkMeals(false, false);
    await tap('Petit-déjeuner');
    checkMeals(true, false);
    await tap('Déjeuner');
    checkMeals(true, true);
    await tap('Petit-déjeuner');
    checkMeals(false, true);
    await tap('Déjeuner');
    checkMeals(false, false);
    for (const slot of MEAL_SLOTS) {
      expect(findButton(`Options · ${slot.label}`)).toBeDefined();
      expect(
        findButton(
          `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${slot.label}`,
        ),
      ).toBeDefined();
    }
    await tap('Options · Déjeuner');
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotSameAsYesterday']} · Déjeuner`,
    );
    expect(copyYesterday).toHaveBeenCalledWith(MEAL_SLOTS[1]!.id);
    checkMeals(false, false);
  });

  it('folds meals on date, tab and food page changes without clearing the search', async () => {
    const day = '2026-09-15';
    const diary = (date: string, isFocused = true) => (
      <DiaryView
        date={date}
        isFocused={isFocused}
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        onChangeDate={vi.fn()}
      />
    );
    const breakfast = MEAL_SLOTS[0]!.label;
    const isOpen = () =>
      findButton(breakfast)?.props.accessibilityState.expanded;
    await mount(diary(day));
    await tap(breakfast);
    expect(isOpen()).toBe(true);
    await act(async () => root!.update(diary('2026-09-16')));
    expect(isOpen()).toBe(false);
    await act(async () => root!.update(diary(day)));
    expect(isOpen()).toBe(false);

    await tap(breakfast);
    await act(async () => root!.update(diary(day, false)));
    await act(async () => root!.update(diary(day)));
    expect(isOpen()).toBe(false);

    await tap(breakfast);
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${breakfast}`,
    );
    const field = nutritionCoreFr['nutrition.search.placeholder'];
    await typeText(field, 'avoine');
    await act(async () => root!.update(diary(day, false)));
    await act(async () => root!.update(diary(day)));
    expect(findField(field)?.props.value).toBe('avoine');
    await tap(nutritionCoreFr['nutrition.close']);
    expect(isOpen()).toBe(false);
  });

  describe('meal order', () => {
    const breakfast = MEAL_SLOTS[0]!;
    const lunch = MEAL_SLOTS[1]!;
    const snack: MealSlot = {
      ...breakfast,
      id: '00000000-0000-4000-8000-000000000104',
      key: 'POST_WORKOUT',
      label: 'Après la séance',
      position: 3,
      isDefault: false,
    };
    const button = (id: string) =>
      nodes('Pressable').find((node) => node.props.testID === id);
    const press = async (id: string) => {
      const target = button(id);
      expect(target, id).toBeDefined();
      expect(target!.props.disabled).not.toBe(true);
      await act(async () => target!.props.onPress());
    };
    const order = () =>
      nodes('View')
        .filter((node) => node.props.testID?.startsWith('meal-drag-'))
        .map((node) => node.props.testID.slice('meal-drag-'.length));

    it('previews active meals, cancels cleanly and retries the same order after a failed save', async () => {
      const save = vi.fn().mockRejectedValueOnce(new Error('disk full'));
      await mount(
        <DiaryView
          date="2026-09-15"
          mealSlots={[
            snack,
            { ...MEAL_SLOTS[2]!, archived: true },
            lunch,
            breakfast,
          ]}
          entries={SAMPLE_ENTRIES}
          onChangeDate={vi.fn()}
          onReorderMealSlots={save}
        />,
      );
      await tap(breakfast.label);
      const original = [breakfast.id, lunch.id, snack.id];
      const moved = [snack.id, breakfast.id, lunch.id];
      const moveSnackFirst = async () => {
        await press('meal-order-open');
        expect(order()).toEqual(original);
        expect(button('meal-order-save')?.props.disabled).toBe(true);
        const handle = root!.root.findByProps({
          testID: `meal-drag-${snack.id}`,
        });
        const event = (pageY: number) => ({ nativeEvent: { pageY } });
        await act(async () => handle.props.onResponderGrant(event(280)));
        await act(async () => handle.props.onResponderMove(event(128)));
        await act(async () => handle.props.onResponderRelease(event(128)));
        expect(order()).toEqual(moved);
      };

      await moveSnackFirst();
      await press('sheet-close');
      expect(order()).toEqual([]);
      await moveSnackFirst();
      expect(save).not.toHaveBeenCalled();
      await press('meal-order-save');
      expect(order()).toEqual(moved);
      await press('meal-order-save');
      expect(save.mock.calls).toEqual([[moved], [moved]]);
      expect(order()).toEqual([]);
      expect(
        findButton(breakfast.label)?.props.accessibilityState.expanded,
      ).toBe(true);
      expect(allText()).toContain('438 kcal');
    });

    it('hides the order control when only one meal is active', async () => {
      await mount(
        <DiaryView
          date="2026-09-15"
          mealSlots={[breakfast, { ...lunch, deletedAt: NOW }]}
          entries={[]}
          onChangeDate={vi.fn()}
          onReorderMealSlots={vi.fn()}
        />,
      );
      expect(button('meal-order-open')).toBeUndefined();
    });
  });

  describe('deleting meals and individual foods', () => {
    type SwipeRow = MealSlot | DiaryEntry;
    const breakfast = MEAL_SLOTS[0]!;
    const dinner = MEAL_SLOTS[2]!;
    const oats = SAMPLE_ENTRIES[0]!;
    const almonds: DiaryEntry = {
      ...oats,
      id: '00000000-0000-4000-8000-000000000203',
      name: 'Amandes nature',
    };
    const onDeleteMealSlot = vi.fn();
    const onDeleteEntry = vi.fn();
    const releaseHint = 'Relâcher pour supprimer';

    beforeEach(async () => {
      onDeleteMealSlot.mockClear();
      onDeleteEntry.mockClear();
      await mount(
        <DiaryView
          date="2026-09-15"
          mealSlots={MEAL_SLOTS}
          entries={[...SAMPLE_ENTRIES, almonds]}
          onChangeDate={vi.fn()}
          onDeleteMealSlot={onDeleteMealSlot}
          onDeleteEntry={onDeleteEntry}
          onBulkDelete={vi.fn()}
        />,
      );
    });

    const rowKind = (row: SwipeRow) => ('meal' in row ? 'food' : 'meal');
    const deleteButton = (row: SwipeRow) =>
      nodes('Pressable').find(
        (node) =>
          node.props.testID === `${rowKind(row)}-delete-${row.id}` &&
          !node.props.disabled,
      );
    const responder = (row: SwipeRow) =>
      root!.root.findByProps({ testID: `${rowKind(row)}-swipe-${row.id}` })
        .props;
    const gesture = (dx: number, dy = 0) => ({
      dx,
      dy,
      vx: 0,
      vy: 0,
      numberActiveTouches: 1,
    });
    const drag = async (row: SwipeRow, dx: number) => {
      const props = responder(row);
      let state = gesture(dx);
      expect(props.onMoveShouldSetPanResponderCapture({}, state)).toBe(true);
      await act(async () => {
        props.onPanResponderGrant({}, state);
        props.onPanResponderMove({}, state);
      });
      return {
        move: async (nextDx: number) => {
          state = gesture(nextDx);
          await act(async () => {
            props.onPanResponderMove({}, state);
          });
        },
        release: async () => {
          await act(async () => {
            props.onPanResponderRelease({}, state);
          });
        },
        cancel: async () => {
          await act(async () => {
            props.onPanResponderTerminate({}, state);
          });
        },
      };
    };
    const swipe = async (row: SwipeRow, dx: number) => {
      const finger = await drag(row, dx);
      await finger.release();
    };
    const expectBreakfastDeleted = () => {
      expect(onDeleteMealSlot).toHaveBeenCalledTimes(1);
      expect(onDeleteMealSlot).toHaveBeenCalledWith(breakfast.id, [
        oats.id,
        almonds.id,
      ]);
      expect(onDeleteEntry).not.toHaveBeenCalled();
      expect(nodes('Modal')).toHaveLength(0);
    };
    const expectOnlyAlmondsDeleted = () => {
      expect(onDeleteEntry).toHaveBeenCalledTimes(1);
      expect(onDeleteEntry).toHaveBeenCalledWith(almonds.id);
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
      expect(nodes('Modal')).toHaveLength(0);
    };

    it('deletes the meal and all its foods through its ellipsis menu without another modal', async () => {
      await tap(`Options · ${breakfast.label}`);
      expect(nodes('Modal')).toHaveLength(1);
      const action = nodes('Modal')[0]!.find(
        (node) =>
          String(node.type) === 'Pressable' &&
          renderedText(node) ===
            nutritionCoreFr['nutrition.diary.deleteSlotForDay'],
      );
      expect(action.props.disabled).not.toBe(true);
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
      await act(async () => {
        action.props.onPress();
      });
      expectBreakfastDeleted();
    });

    it('shares a single revealed action between meals and foods and deletes only the tapped food', async () => {
      await tap(breakfast.label);
      await swipe(breakfast, -75);
      await swipe(oats, -75);
      expect(deleteButton(breakfast)).toBeUndefined();
      expect(deleteButton(oats)).toBeDefined();
      await swipe(oats, 75);
      expect(deleteButton(oats)).toBeUndefined();
      await swipe(oats, -75);
      await swipe(almonds, -75);
      expect(deleteButton(oats)).toBeUndefined();
      expect(deleteButton(almonds)).toBeDefined();
      expect(onDeleteEntry).not.toHaveBeenCalled();
      await act(async () => {
        deleteButton(almonds)!.props.onPress();
      });
      expectOnlyAlmondsDeleted();
    });

    it('deletes a food only on release of a sustained left swipe', async () => {
      await tap(breakfast.label);
      const aborted = await drag(almonds, -265);
      await aborted.move(-75);
      await aborted.release();
      expect(onDeleteEntry).not.toHaveBeenCalled();
      await swipe(almonds, 75);
      const finger = await drag(almonds, -265);
      expect(allText()).toContain(releaseHint);
      expect(onDeleteEntry).not.toHaveBeenCalled();
      await finger.release();
      expectOnlyAlmondsDeleted();
    });

    it('disables food swipes during bulk selection and restores them on exit', async () => {
      await tap(breakfast.label);
      await longPressEntry(oats);
      expect(
        root!.root.findAllByProps({ testID: `food-swipe-${almonds.id}` }),
      ).toHaveLength(0);
      expect(deleteButton(almonds)).toBeUndefined();
      await tap(nutritionCoreFr['nutrition.diary.bulkCancel']);
      await swipe(almonds, -75);
      expect(deleteButton(almonds)).toBeDefined();
      expect(onDeleteEntry).not.toHaveBeenCalled();
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
    });

    it('ignores small and vertical movements and reveals at most one action', async () => {
      await tap(breakfast.label);
      const capture = responder(breakfast).onMoveShouldSetPanResponderCapture;
      expect(capture({}, gesture(-3))).toBe(false);
      expect(capture({}, gesture(-20, 75))).toBe(false);
      expect(deleteButton(breakfast)).toBeUndefined();
      await swipe(breakfast, -75);
      expect(deleteButton(breakfast)).toBeDefined();
      await swipe(breakfast, 75);
      expect(deleteButton(breakfast)).toBeUndefined();
      expect(allText()).toContain(SAMPLE_ENTRIES[0]!.name);

      await swipe(breakfast, -75);
      await swipe(dinner, -75);
      expect(deleteButton(breakfast)).toBeUndefined();
      expect(deleteButton(dinner)).toBeDefined();
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
      await act(async () => {
        deleteButton(dinner)!.props.onPress();
      });
      expect(onDeleteMealSlot).toHaveBeenCalledTimes(1);
      expect(onDeleteMealSlot).toHaveBeenCalledWith(dinner.id, []);
      expect(nodes('Modal')).toHaveLength(0);
    });

    it('deletes the meal and its foods immediately when the revealed button is tapped', async () => {
      await swipe(breakfast, -75);
      expect(deleteButton(breakfast)!.props.accessibilityLabel).toBe(
        `Supprimer pour ce jour · ${breakfast.label}`,
      );
      expect(renderedText(deleteButton(breakfast)!)).toBe('Supprimer');
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
      await act(async () => {
        deleteButton(breakfast)!.props.onPress();
      });
      expectBreakfastDeleted();
    });

    it.each([
      { start: 'closed', dx: -265 },
      { start: 'revealed', dx: -155 },
    ])(
      'deletes on release after a long swipe from a $start row',
      async ({ start, dx }) => {
        if (start === 'revealed') await swipe(breakfast, -75);
        const finger = await drag(breakfast, dx);
        expect(allText()).toContain(releaseHint);
        expect(onDeleteMealSlot).not.toHaveBeenCalled();
        await finger.release();
        expectBreakfastDeleted();
      },
    );

    it('cancels the deletion when the finger retreats or the system interrupts', async () => {
      const interrupted = await drag(breakfast, -265);
      expect(allText()).toContain(releaseHint);
      await interrupted.cancel();
      expect(allText()).not.toContain(releaseHint);
      expect(onDeleteMealSlot).not.toHaveBeenCalled();

      const finger = await drag(breakfast, -265);
      expect(allText()).toContain(releaseHint);
      await finger.move(-75);
      expect(allText()).not.toContain(releaseHint);
      await finger.release();
      expect(onDeleteMealSlot).not.toHaveBeenCalled();
      expect(nodes('Modal')).toHaveLength(0);
    });

    it('supports direct deletion through the accessibility action', async () => {
      const title = findButton(breakfast.label)!;
      expect(title.props.accessibilityActions).toContainEqual({
        name: 'delete',
        label: 'Supprimer pour ce jour',
      });
      await act(async () => {
        title.props.onAccessibilityAction({
          nativeEvent: { actionName: 'delete' },
        });
      });
      expectBreakfastDeleted();
    });
  });

  it('distinguishes removing one day from removing a custom meal going forward in English', async () => {
    const breakfast = MEAL_SLOTS[0]!;
    const custom = {
      ...MEAL_SLOTS[1]!,
      label: 'After training',
      isDefault: false,
    };
    const onDelete = vi.fn();
    await mount(
      <DiaryView
        locale="en"
        date="2026-09-15"
        mealSlots={[breakfast, custom]}
        entries={[]}
        onChangeDate={vi.fn()}
        onDeleteMealSlot={onDelete}
      />,
    );
    expect(
      findButton(`Options · ${breakfast.label}`)?.props.accessibilityActions,
    ).toContainEqual({ name: 'delete', label: 'Remove for this day only' });
    const options = `Options · ${custom.label}`;
    expect(findButton(options)?.props.accessibilityActions).toContainEqual({
      name: 'delete',
      label: 'Remove from this day on',
    });
    await tap(options);
    await tap('Remove from this day on');
    expect(onDelete).toHaveBeenCalledWith(custom.id, []);
  });

  it('keeps logged foods and their energy visible after the last meal was removed', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={[]}
        entries={SAMPLE_ENTRIES}
        onChangeDate={vi.fn()}
        onCreateMealSlot={vi.fn()}
        onDeleteMealSlot={vi.fn()}
      />,
    );

    expect(allText()).toContain('Aliments sans repas');
    expect(allText()).toContain('438 kcal');
    await tap('Aliments sans repas');
    for (const food of SAMPLE_ENTRIES) {
      expect(allText()).toContain(food.name);
    }
    expect(findButton('Ajouter un repas')).toBeDefined();
  });

  it('can move preserved foods into the only remaining meal', async () => {
    const onMoveEntry = vi.fn();
    const food = SAMPLE_ENTRIES[0]!;
    const dinner = MEAL_SLOTS[2]!;
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={[dinner]}
        entries={[food]}
        onChangeDate={vi.fn()}
        onMoveEntry={onMoveEntry}
      />,
    );

    expect(allText()).toContain('Aliments sans repas');
    expect(findButton('Options · Dîner')?.props.accessibilityValue.text).toBe(
      '—',
    );
    await tap('Aliments sans repas');
    await tap(`Options · ${food.name}`);
    const move = nutritionCoreFr['nutrition.diary.entryMove'];
    await tap(move);
    await tap(`${move} → ${dinner.label}`);
    expect(onMoveEntry).toHaveBeenCalledWith(food.id, dinner.id);
  });

  it('moves or deletes the selected food through its own menu', async () => {
    const onMoveEntry = vi.fn();
    const onDeleteEntry = vi.fn();
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        onChangeDate={vi.fn()}
        onMoveEntry={onMoveEntry}
        onDeleteEntry={onDeleteEntry}
      />,
    );

    await tap('Déjeuner');
    await tap(`Options · ${SAMPLE_ENTRIES[1]!.name}`);
    await tap(nutritionCoreFr['nutrition.diary.entryMove']);
    await tap(
      `${nutritionCoreFr['nutrition.diary.entryMove']} → ${MEAL_SLOTS[2]!.label}`,
    );
    expect(onMoveEntry).toHaveBeenCalledWith(
      SAMPLE_ENTRIES[1]!.id,
      MEAL_SLOTS[2]!.id,
    );
    await tap('Petit-déjeuner');
    await tap(`Options · ${SAMPLE_ENTRIES[0]!.name}`);
    await tap(nutritionCoreFr['nutrition.diary.entryDelete']);
    expect(onDeleteEntry).toHaveBeenCalledWith(SAMPLE_ENTRIES[0]!.id);
  });

  it('shows the selected day’s totals and opens food search only through the meal rows', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        calorieGoal={1750}
        proteinGoalG={150}
        carbsGoalG={270}
        fatGoalG={80}
        onChangeDate={vi.fn()}
        onBarcodeLookup={vi.fn()}
      />,
    );

    expect(allText()).toContain('Énergie du jour');
    expect(allText()).toContain('25 %');
    expect(allText()).toContain('53,5 / 150 g');
    expect(allText()).toContain('30 / 270 g');
    expect(allText()).toContain('8,9 / 80 g');
    expect(findButton('Petit-déjeuner')?.props.accessibilityValue.text).toBe(
      '190 kcal',
    );
    const dinner = root!.root.findByProps({
      testID: `diary-meal-${MEAL_SLOTS[2]!.id}`,
    });
    expect(renderedText(dinner)).toContain('—');
    expect(findButton('Dîner')).toBeUndefined();
    for (const testID of ['diary-add-food', 'diary-scan-barcode']) {
      expect(root!.root.findAllByProps({ testID })).toHaveLength(0);
    }
    const addFood = nutritionCoreFr['nutrition.diary.slotAddFood'];
    const scan = barcodeCameraFr['barcodeCamera.openScanner'];
    expect(findButton(addFood)).toBeUndefined();
    expect(findButton(scan)).toBeUndefined();
    await tap(`${addFood} · Dîner`);
    expect(allText()).toContain(nutritionCoreFr['nutrition.search.title']);
    await tap(scan);
    expect(nodes('Modal').some((m) => m.props.visible === true)).toBe(true);
  });

  it('starts empty days at zero with the full energy budget available', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        calorieGoal={1750}
        proteinGoalG={150}
        carbsGoalG={270}
        fatGoalG={80}
        onChangeDate={vi.fn()}
      />,
    );
    const summary = root!.root.findByType(NutritionSummary);
    const text = renderedText(summary).replace(/\s/g, '');
    expect(text).toContain('0/1750kcal');
    expect(text).toContain('1750kcalrestantes');
    expect(text).toContain('0%');
    expect(text).toContain('0/150g');
    expect(text).toContain('0/270g');
    expect(text).toContain('0/80g');
    expect(text).not.toContain('—');
    expect(summary.findAllByType(Image)).toHaveLength(0);
    expect(allText()).not.toContain(
      nutritionCoreFr['nutrition.diary.partialTotals'],
    );
  });

  it('shows zero intake without inventing a target on empty days', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        onChangeDate={vi.fn()}
      />,
    );
    const text = renderedText(root!.root.findByType(NutritionSummary));
    expect(text).toContain('0 kcal');
    expect(text.match(/0 g/g)).toHaveLength(3);
    expect(text).not.toMatch(/[—%]/);
  });

  it.each([
    { missing: 'goal', entries: SAMPLE_ENTRIES, calorieGoal: undefined },
    {
      missing: 'calories',
      entries: [{ ...SAMPLE_ENTRIES[0]!, nutrients: {} }],
      calorieGoal: 1750,
    },
  ])(
    'shows no photo in daily energy when the $missing value is missing',
    async ({ entries, calorieGoal }) => {
      await mount(
        <DiaryView
          date="2026-09-15"
          mealSlots={MEAL_SLOTS}
          entries={entries}
          calorieGoal={calorieGoal}
          onChangeDate={vi.fn()}
        />,
      );
      const summary = root!.root.findByType(NutritionSummary);
      expect(renderedText(summary)).toContain('Énergie du jour');
      expect(summary.findAllByType(Image)).toHaveLength(0);
      expect(renderedText(summary)).not.toContain('%');
    },
  );

  it('keeps missing energy and macros unknown and reports partial data', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[
          {
            ...SAMPLE_ENTRIES[0]!,
            nutrients: { protein: { value: 0, unit: 'g' } },
          },
        ]}
        locale="en"
        calorieGoal={1750}
        proteinGoalG={150}
        carbsGoalG={270}
        onChangeDate={vi.fn()}
      />,
    );

    expect(allText()).toContain('Daily energy');
    expect(allText()).not.toContain('Daily summary');
    expect(allText()).toContain(
      nutritionCoreEn['nutrition.diary.partialTotals'],
    );
    expect(allText()).toContain('0 / 150 g');
    expect(allText()).toContain('— / 270 g');
    expect(allText()).not.toContain('0 %');
    await tap('Petit-déjeuner');
    const row = root!.root.findByProps({
      testID: `diary-entry-${SAMPLE_ENTRIES[0]!.id}`,
    });
    const detail = renderedText(row).replace(/\s/g, '');
    expect(detail).toContain('P0g');
    expect(detail).toContain('C—');
    expect(detail).toContain('F—');
    expect(detail).not.toContain('0kcal');
    expect(findButton('Petit-déjeuner')?.props.accessibilityValue.text).toBe(
      '—',
    );
  });

  it('creates a meal inside the meals card and clears the draft on cancel', async () => {
    const onCreateMealSlot = vi.fn();
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        onChangeDate={vi.fn()}
        onCreateMealSlot={onCreateMealSlot}
      />,
    );

    const card = root!.root.findByProps({ testID: 'diary-meals' });
    const addMeal = card.findByProps({ testID: 'diary-add-meal' });
    expect(addMeal.props.accessibilityLabel).toBe('Ajouter un repas');
    expect(allText().match(/Ajouter un repas/g)).toHaveLength(1);
    expect(renderedText(card)).toMatch(/Dîner.*Ajouter un repas/s);
    const field = nutritionCoreFr['nutrition.diary.newSlotLabel'];
    const save = nutritionCoreFr['nutrition.diary.createSlot'];
    expect(findField(field)).toBeUndefined();
    await tap('Ajouter un repas');
    expect(card.findByProps({ accessibilityLabel: field }).props.value).toBe(
      '',
    );
    await typeText(field, '   ');
    expect(findButton(save)?.props.disabled).toBe(true);
    await typeText(field, 'Goûter');
    await tap(nutritionCoreFr['nutrition.cancel']);
    expect(findField(field)).toBeUndefined();
    expect(onCreateMealSlot).not.toHaveBeenCalled();

    await tap('Ajouter un repas');
    expect(findField(field)?.props.value).toBe('');
    await typeText(field, '  Post-entraînement  ');
    await tap(save);
    expect(onCreateMealSlot).toHaveBeenCalledTimes(1);
    expect(onCreateMealSlot).toHaveBeenCalledWith('Post-entraînement');
    expect(findField(field)).toBeUndefined();
    expect(findButton('Ajouter un repas')).toBeDefined();
  });

  it.each([
    ['2026-12-31', 'Hier', 'fr'],
    ['2027-01-01', 'Aujourd’hui', 'fr'],
    ['2027-01-02', 'Demain', 'fr'],
    ['2027-01-03', 'Dimanche', 'fr'],
    ['2027-01-02', 'Tomorrow', 'en'],
  ] as const)(
    'shows the correct selected day for %s (%s)',
    async (date, label, locale) => {
      const onChangeDate = vi.fn();
      await mount(
        <DiaryView
          date={date}
          todayDate="2027-01-01"
          locale={locale}
          mealSlots={MEAL_SLOTS}
          entries={[]}
          onChangeDate={onChangeDate}
        />,
      );
      const button = root!.root.findByProps({ testID: 'diary-selected-date' });
      expect(renderedText(button)).toContain(label);
      if (date !== '2027-01-01')
        expect(renderedText(button)).not.toContain('Aujourd’hui');
      expect(button.props.accessibilityValue.text).toContain(date.slice(0, 4));
      expect(findButton(date)?.props.accessibilityState.selected).toBe(true);
      await act(async () => button.props.onPress());
      expect(onChangeDate).toHaveBeenCalledWith('2027-01-01');
    },
  );

  it.each([
    ['fr', 'Semaine précédente', '2026-12-25'],
    ['en', 'Next week', '2027-01-08'],
  ] as const)(
    'prepares and opens the same weekday with %s week navigation',
    async (locale, label, expected) => {
      const prepare = vi.fn();
      const change = vi.fn();
      await mount(
        <DiaryView
          date="2027-01-01"
          todayDate="2027-01-04"
          locale={locale}
          mealSlots={MEAL_SLOTS}
          entries={[]}
          onPrepareDate={prepare}
          onChangeDate={change}
        />,
      );
      await act(async () => findButton(label)!.props.onPressIn());
      expect(prepare).toHaveBeenCalledExactlyOnceWith(expected);
      expect(change).not.toHaveBeenCalled();
      await tap(label);
      expect(change).toHaveBeenCalledExactlyOnceWith(expected);
    },
  );

  it('handles date navigation, copying and bulk actions without private notes or day options', async () => {
    const onChangeDate = vi.fn();
    const onCopyFromYesterday = vi.fn();
    const onBulkDelete = vi.fn();
    const onBulkMove = vi.fn();
    const onLogFood = vi.fn();

    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-16"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        loggedDates={['2026-09-15']}
        searchResults={[SAMPLE_FOOD]}
        searchDebounceMs={0}
        locale="fr"
        onChangeDate={onChangeDate}
        onCopyFromYesterday={onCopyFromYesterday}
        onBulkDelete={onBulkDelete}
        onBulkMove={onBulkMove}
        onLogFood={onLogFood}
      />,
    );

    await tap('Petit-déjeuner');
    await tap('Déjeuner');
    expect(allText()).toContain(SAMPLE_ENTRIES[0]!.name);
    expect(allText()).toContain(SAMPLE_ENTRIES[1]!.name);
    expect(allText()).toContain('1 × 1 bol (50 g)');
    expect(allText()).not.toMatch(/08:15|12:45/);
    expect(findButton('Options du jour')).toBeUndefined();
    expect(findButton('Sélection multiple')).toBeUndefined();
    expect(findButton('Note privée du jour')).toBeUndefined();
    expect(
      findButton(nutritionCoreFr['nutrition.diary.openGoals']),
    ).toBeUndefined();

    await tap(nutritionCoreFr['nutrition.diary.prevWeek']);
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-09-08');
    await tap(nutritionCoreFr['nutrition.diary.nextWeek']);
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-09-22');
    await tap('2026-09-14');
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-09-14');
    await tap(nutritionCoreFr['nutrition.diary.quickDateYesterday']);
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-09-16');

    // Copy from yesterday (§63)
    await tap(`Options · ${MEAL_SLOTS[0]!.label}`);
    expect(allText()).not.toContain('Note du repas');
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotSameAsYesterday']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(onCopyFromYesterday).toHaveBeenCalledWith(MEAL_SLOTS[0]!.id);

    // Long press selects the first entry. Deselecting it disables bulk actions.
    await longPressEntry(SAMPLE_ENTRIES[0]!);
    await tap(
      `${nutritionCoreFr['nutrition.diary.entryDeselect']} · ${SAMPLE_ENTRIES[0]!.name}`,
    );
    expect(
      findButton(nutritionCoreFr['nutrition.diary.bulkDelete'])?.props.disabled,
    ).toBe(true);
    expect(
      findButton(nutritionCoreFr['nutrition.diary.bulkMove'])?.props.disabled,
    ).toBe(true);

    // Select both entries and bulk move to Dinner
    await tap(
      `${nutritionCoreFr['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[0]!.name}`,
    );
    await tap(
      `${nutritionCoreFr['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[1]!.name}`,
    );
    await tap(nutritionCoreFr['nutrition.diary.bulkMove']);
    await tap(
      `${nutritionCoreFr['nutrition.diary.bulkTargetSlot']} · ${MEAL_SLOTS[2]!.label}`,
    );
    await tap(nutritionCoreFr['nutrition.diary.confirmMove']);
    expect(onBulkMove).toHaveBeenCalledWith(
      [SAMPLE_ENTRIES[0]!.id, SAMPLE_ENTRIES[1]!.id],
      MEAL_SLOTS[2]!.id,
    );

    // Bulk delete flow
    await longPressEntry(SAMPLE_ENTRIES[0]!);
    await tap(nutritionCoreFr['nutrition.diary.bulkDelete']);
    expect(onBulkDelete).toHaveBeenCalledWith([SAMPLE_ENTRIES[0]!.id]);

    // Sub-view switching: Add food -> FoodSearch -> FoodDetails -> Log -> back to Diary
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(allText()).toContain(nutritionCoreFr['nutrition.search.title']);
    await tap(SAMPLE_FOOD.name);
    expect(nutritionSummary()).toContain('190 kcal');
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLogFood).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ mealSlotId: MEAL_SLOTS[0]!.id }),
    );
    expect(allText()).toContain('Mes repas');
    expect(allText()).not.toContain('Résumé du jour');
  });

  it('hides all entry times and supports cancelling selection, copying and duplicating', async () => {
    const onChangeDate = vi.fn();
    const onBulkCopy = vi.fn();
    const onBulkDuplicate = vi.fn();
    const hiddenEntry: DiaryEntry = {
      ...SAMPLE_ENTRIES[0]!,
      timestampHidden: true,
    };

    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[hiddenEntry, SAMPLE_ENTRIES[1]!]}
        locale="en"
        onChangeDate={onChangeDate}
        onBulkCopy={onBulkCopy}
        onBulkDuplicate={onBulkDuplicate}
      />,
    );

    await tap('Petit-déjeuner');
    await tap('Déjeuner');
    expect(allText()).not.toMatch(/08:15|12:45/);
    expect(findButton('Day options')).toBeUndefined();
    expect(allText()).toContain('150 g');
    await longPressEntry(hiddenEntry);
    await tap(nutritionCoreEn['nutrition.diary.bulkCancel']);
    expect(
      findButton(nutritionCoreEn['nutrition.diary.bulkCopy']),
    ).toBeUndefined();
    expect(onBulkCopy).not.toHaveBeenCalled();
    expect(onBulkDuplicate).not.toHaveBeenCalled();

    // Bulk copy
    await longPressEntry(SAMPLE_ENTRIES[1]!);
    await tap(nutritionCoreEn['nutrition.diary.bulkCopy']);
    await typeText(
      nutritionCoreEn['nutrition.diary.bulkTargetDate'],
      '2026-09-17',
    );
    await tap(nutritionCoreEn['nutrition.diary.confirmCopy']);
    expect(onBulkCopy).toHaveBeenCalledWith(
      [SAMPLE_ENTRIES[1]!.id],
      '2026-09-17',
      MEAL_SLOTS[0]!.id,
    );

    // Bulk duplicate
    await longPressEntry(SAMPLE_ENTRIES[1]!);
    await tap(nutritionCoreEn['nutrition.diary.bulkDuplicate']);
    expect(onBulkDuplicate).toHaveBeenCalledWith([SAMPLE_ENTRIES[1]!.id]);
  });

  it('lets users choose the bulk copy destination and save a meal through its options', async () => {
    const onBulkCopy = vi.fn();
    const onSaveSlotAsSavedMeal = vi.fn();

    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        locale="fr"
        onChangeDate={vi.fn()}
        onBulkCopy={onBulkCopy}
        onSaveSlotAsSavedMeal={onSaveSlotAsSavedMeal}
      />,
    );

    const saveLabel = `${nutritionCoreFr['nutrition.diary.saveAsMeal']} · ${MEAL_SLOTS[0]!.label}`;
    await tap(`Options · ${MEAL_SLOTS[0]!.label}`);
    const saveAction = findButton(saveLabel)!;
    const actionStyles = saveAction.props.style({ pressed: false });
    expect(Object.assign({}, ...actionStyles).minHeight).toBeGreaterThanOrEqual(
      44,
    );
    await tap(saveLabel);
    await typeText(
      nutritionCoreFr['nutrition.diary.saveAsMealName'],
      'Mon petit-déj protéiné',
    );
    await tap(nutritionCoreFr['nutrition.diary.saveAsMealConfirm']);
    expect(onSaveSlotAsSavedMeal).toHaveBeenCalledWith(
      MEAL_SLOTS[0],
      [SAMPLE_ENTRIES[0]],
      'Mon petit-déj protéiné',
    );
    expect(allText()).toContain('Mon petit-déj protéiné');

    // Bulk copy to chosen target slot (Dîner)
    await tap('Petit-déjeuner');
    await longPressEntry(SAMPLE_ENTRIES[0]!);
    await tap(nutritionCoreFr['nutrition.diary.bulkCopy']);
    await tap(
      `${nutritionCoreFr['nutrition.diary.bulkTargetSlot']} · ${MEAL_SLOTS[2]!.label}`,
    );
    await tap(nutritionCoreFr['nutrition.diary.confirmCopy']);
    expect(onBulkCopy).toHaveBeenCalledWith(
      [SAMPLE_ENTRIES[0]!.id],
      '2026-09-15',
      MEAL_SLOTS[2]!.id,
    );
  });

  it('still opens the scanner when the diary is launched with the barcode action', async () => {
    await mount(
      <DiaryView
        initialAction="barcode"
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        locale="fr"
        onChangeDate={vi.fn()}
        onBarcodeLookup={vi.fn()}
      />,
    );

    expect(allText()).toContain(nutritionCoreFr['nutrition.search.title']);
    expect(nodes('Modal').some((m) => m.props.visible === true)).toBe(true);
  });

  it('opens nutrition goals in one tap from the daily energy card', async () => {
    const onOpenNutritionGoals = vi.fn();
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        locale="fr"
        onOpenNutritionGoals={onOpenNutritionGoals}
        onChangeDate={vi.fn()}
      />,
    );

    const summary = root!.root.findByType(NutritionSummary);
    const shortcuts = nodes('Pressable').filter(
      (n) => n.props.testID === 'diary-tools',
    );
    expect(shortcuts).toHaveLength(1);
    expect(summary.findAllByProps({ testID: 'diary-tools' })).toContain(
      shortcuts[0],
    );
    await tap(nutritionCoreFr['nutrition.diary.openGoals']);
    expect(onOpenNutritionGoals).toHaveBeenCalledTimes(1);
    expect(nodes('Modal').some((m) => m.props.visible)).toBe(false);
  });

  it('logs once to the chosen meal and returns to the diary as soon as the save succeeds', async () => {
    const save = Promise.withResolvers<void>();
    const onQuickLogFood = vi.fn(() => save.promise);
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        searchResults={[SAMPLE_FOOD, SECOND_FOOD]}
        searchDebounceMs={0}
        locale="fr"
        onChangeDate={vi.fn()}
        onQuickLogFood={onQuickLogFood}
      />,
    );

    await tap(
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(allText()).toContain(nutritionCoreFr['nutrition.search.title']);

    const quickLog = nutritionCoreFr['nutrition.search.quickLogLabel'];
    const addOats = findButton(`${quickLog} · ${SAMPLE_FOOD.name}`)!;
    await act(async () => {
      addOats.props.onPress();
      addOats.props.onPress();
    });
    expect(onQuickLogFood).toHaveBeenCalledExactlyOnceWith(
      SAMPLE_FOOD,
      MEAL_SLOTS[0],
    );
    expect(
      findButton(`${quickLog} · ${SECOND_FOOD.name}`)?.props.disabled,
    ).toBe(true);

    await act(async () => {
      save.resolve();
      await save.promise;
    });
    expect(allText()).toContain('Mes repas');
    expect(allText()).not.toContain(nutritionCoreFr['nutrition.search.title']);
  });

  it('keeps the query and allows a retry when quick logging fails', async () => {
    const onQuickLogFood = vi
      .fn()
      .mockRejectedValueOnce(new Error('DB_FAIL'))
      .mockResolvedValueOnce(undefined);
    await mount(
      <DiaryView
        initialAction="search"
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        searchResults={[SAMPLE_FOOD]}
        searchDebounceMs={0}
        locale="fr"
        onChangeDate={vi.fn()}
        onQuickLogFood={onQuickLogFood}
      />,
    );
    const field = nutritionCoreFr['nutrition.search.placeholder'];
    const add = `${nutritionCoreFr['nutrition.search.quickLogLabel']} · ${SAMPLE_FOOD.name}`;
    await typeText(field, 'avoine');
    await tap(add);
    expect(allText()).toContain(nutritionCoreFr['nutrition.errorGeneric']);
    expect(findField(field)?.props.value).toBe('avoine');
    await tap(add);
    expect(allText()).toContain('Mes repas');
  });

  it('confirms the copy in the meal icon and announces its source date without adding a row', async () => {
    const onCopyFromYesterday = vi.fn().mockResolvedValue('2026-09-14');
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        locale="fr"
        onChangeDate={vi.fn()}
        onCopyFromYesterday={onCopyFromYesterday}
      />,
    );

    expect(
      findButton(
        `${nutritionCoreFr['nutrition.diary.copyYesterdayInline']} · Petit-déjeuner`,
      ),
    ).toBeUndefined();
    const dinnerCopyBtn = findButton(
      `${nutritionCoreFr['nutrition.diary.copyYesterdayInline']} · Dîner`,
    );
    expect(dinnerCopyBtn).toBeDefined();
    expect(renderedText(dinnerCopyBtn!)).toBe('Hier');
    expect(renderedText(findButton('Options · Dîner')!)).toBe('Dîner');

    await tap(
      `${nutritionCoreFr['nutrition.diary.copyYesterdayInline']} · Dîner`,
    );
    expect(onCopyFromYesterday).toHaveBeenCalledExactlyOnceWith(
      MEAL_SLOTS[2]!.id,
    );
    const dinner = root!.root.findByProps({
      testID: `diary-meal-${MEAL_SLOTS[2]!.id}`,
    });
    const header = findButton('Options · Dîner')!;
    expect(header.findByType(Icon).props.name).toBe('check');
    expect(header.props.accessibilityValue.text).toBe(
      'Repas du 14 sept. copié.',
    );
    expect(renderedText(dinner)).not.toContain('Repas du 14 sept. copié.');
  });

  it('keeps diary controls mounted and enabled while copying, ignores double taps and stays silent when yesterday was empty', async () => {
    const pending = Promise.withResolvers<string | null>();
    const onCopyFromYesterday = vi.fn(() => pending.promise);
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        onChangeDate={vi.fn()}
        onCreateMealSlot={vi.fn()}
        onDeleteMealSlot={vi.fn()}
        onCopyFromYesterday={onCopyFromYesterday}
      />,
    );
    const before = allText();
    const controls = [
      nutritionCoreFr['nutrition.diary.prevWeek'],
      nutritionCoreFr['nutrition.diary.nextWeek'],
      'Copier hier · Dîner',
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Dîner`,
      nutritionCoreFr['nutrition.diary.addSlot'],
    ].map((label) => ({ label, button: findButton(label) }));
    const copy = findButton('Copier hier · Déjeuner')!;
    await act(async () => {
      copy.props.onPress();
      copy.props.onPress();
    });
    expect(onCopyFromYesterday).toHaveBeenCalledExactlyOnceWith(
      MEAL_SLOTS[1]!.id,
    );
    for (const { label, button } of controls) {
      expect(button, label).toBeDefined();
      expect(findButton(label), label).toBe(button);
      expect(button!.props.disabled, label).not.toBe(true);
    }

    await act(async () => {
      pending.resolve(null);
    });
    expect(allText()).toBe(before);
    expect(
      nodes('View').some((n) => n.props.accessibilityRole === 'alert'),
    ).toBe(false);
    expect(findButton('Copier hier · Déjeuner')?.props.disabled).toBe(false);
  });

  it('still reports a failed copy on the affected meal', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        onChangeDate={vi.fn()}
        onCopyFromYesterday={vi
          .fn()
          .mockRejectedValue(new Error('Failed to copy'))}
      />,
    );
    await tap('Copier hier · Dîner');
    const dinner = root!.root.findByProps({
      testID: `diary-meal-${MEAL_SLOTS[2]!.id}`,
    });
    expect(renderedText(dinner)).toContain(
      nutritionCoreFr['nutrition.errorGeneric'],
    );
    expect(findButton('Copier hier · Dîner')?.props.disabled).toBe(false);
  });

  it('does not show copy feedback on a different day selected before completion', async () => {
    const pending = Promise.withResolvers<string | null>();
    const diary = (date: string) => (
      <DiaryView
        date={date}
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        onChangeDate={vi.fn()}
        onCopyFromYesterday={() => pending.promise}
      />
    );
    await mount(diary('2026-09-15'));
    await act(async () => {
      findButton('Copier hier · Déjeuner')!.props.onPress();
    });
    await act(async () => {
      root!.update(diary('2026-09-16'));
    });
    const before = allText();
    await act(async () => {
      pending.resolve('2026-09-14');
    });
    expect(allText()).toBe(before);
    expect(
      findButton('Options · Déjeuner')?.props.accessibilityValue,
    ).toBeUndefined();
  });

  it('P1-11: displays Base + Activité budget breakdown and applies computeDisplayedCarbs in NET_CARBS mode', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        calorieGoal={2400}
        baseCalorieGoal={2000}
        exerciseCaloriesAdded={400}
        carbDisplayMode="NET_CARBS"
        netCarbsRegion="US"
        proteinGoalG={150}
        carbsGoalG={200}
        fatGoalG={70}
        locale="fr"
        onChangeDate={vi.fn()}
      />,
    );

    const text = allText();
    expect(text).toContain('Base 2000 + Activité 400 = 2400 kcal');
    // SAMPLE_ENTRIES has 30g carbs and 5g fiber -> US Net Carbs = 25g
    expect(text).toContain('25 / 200 g');
    expect(text).toContain('Glucides nets (US)');
  });

  it('only offers editing for saved personal foods in Recents even if a scan has the same name', async () => {
    const saved: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      provider: 'CUSTOM',
      qualityLabel: 'PERSONAL',
      id: 'personal-oats',
    };
    const scan = { ...saved, id: 'name:oats', externalId: undefined };
    const onEditFood = vi.fn();
    const onQuickLog = vi.fn();
    await mount(
      <FoodSearch
        locale="fr"
        initialTab="RECENT"
        results={[]}
        recentFoods={[scan, saved]}
        myFoods={[saved]}
        onEditFood={onEditFood}
        onSelectFood={vi.fn()}
        onQuickLog={onQuickLog}
      />,
    );
    expect(
      root!.root.findAllByProps({ testID: 'food-edit-' + scan.id }),
    ).toHaveLength(0);
    await tap(
      `${nutritionCoreFr['nutrition.search.editCustomFood']} · ${saved.name}`,
    );
    expect(onEditFood).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it('P3-07: opens pre-filled FoodCreator when editing a CUSTOM food from My Foods or FoodDetails', async () => {
    const customFood: CanonicalFoodItem = {
      ...SAMPLE_FOOD,
      id: '00000000-0000-4000-8000-000000000999',
      externalId: '00000000-0000-4000-8000-000000000999',
      provider: 'CUSTOM',
      qualityLabel: 'PERSONAL',
      name: 'Granola Maison',
    };
    const onCreateCustomFood = vi.fn(async (input) => ({
      ...customFood,
      name: input.name,
    }));

    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={[]}
        myFoods={[customFood]}
        searchResults={[customFood]}
        locale="fr"
        onChangeDate={vi.fn()}
        onCreateCustomFood={onCreateCustomFood}
      />,
    );

    await tap(
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${MEAL_SLOTS[0]!.label}`,
    );
    await tap(nutritionCoreFr['nutrition.search.tab.MY_FOODS']);
    await tap(
      `${nutritionCoreFr['nutrition.search.editCustomFood']} · ${customFood.name}`,
    );

    expect(allText()).toContain(nutritionCoreFr['nutrition.creator.titleEdit']);
    expect(
      findField(nutritionCoreFr['nutrition.creator.name'])?.props.value,
    ).toBe('Granola Maison');

    await typeText(
      nutritionCoreFr['nutrition.creator.name'],
      'Granola Maison Protéiné',
    );
    await tap(nutritionCoreFr['nutrition.creator.submitEdit']);

    expect(onCreateCustomFood).toHaveBeenCalledWith(
      expect.objectContaining({
        id: customFood.id,
        name: 'Granola Maison Protéiné',
      }),
    );
  });
});
