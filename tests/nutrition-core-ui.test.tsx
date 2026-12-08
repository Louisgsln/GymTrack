import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr as baseFr, en as baseEn } from '../src/i18n/messages';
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
import type {
  CanonicalFoodItem,
  DiaryEntry,
  FoodNote,
  MealSlot,
} from '../src/types/nutrition';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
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
  it('recalculates fractional servings live, preserves unknown micros as dash, toggles favorite, supports multi-day log and submits error reports', async () => {
    const onToggleFavorite = vi.fn();
    const onLog = vi.fn();
    const onReportError = vi.fn();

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
        onReportError={onReportError}
      />,
    );

    // Displays quality badge, warning, brand, barcode, and default serving (50g = 190 kcal)
    expect(allText()).toContain(nutritionCoreFr['nutrition.quality.VERIFIED']);
    expect(allText()).toContain('Vérifiez le poids cuit vs cru');
    expect(allText()).toContain('190 kcal');
    expect(allText()).toContain('7 g');
    // Micronutrients accordion is collapsed by default so CTA is immediately accessible
    const initialText = allText();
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
    await tap('1.5×');
    expect(allText()).toContain('285 kcal');
    expect(allText()).toContain('10.5 g');

    // Fractional input 0.25 on 100g serving => 25g => 95 kcal
    await tap('100 g');
    await typeText(nutritionCoreFr['nutrition.details.quantity'], '0,25');
    expect(allText()).toContain('95 kcal');

    // Custom gram option: 150 g * 1x => 570 kcal
    await tap(
      tNutrition('fr', 'nutrition.details.customOption', { unit: 'g' }),
    );
    await tap('1×');
    await typeText(
      tNutrition('fr', 'nutrition.details.customAmount', { unit: 'g' }),
      '150',
    );
    expect(allText()).toContain('570 kcal');

    // Switch back to 100g * 0.25 for multi-day logging assertion
    await tap('100 g');
    await typeText(nutritionCoreFr['nutrition.details.quantity'], '0,25');

    // Multi-day logging
    await tap(nutritionCoreFr['nutrition.details.multiDayToggle']);
    await tap('2026-09-16');
    await typeText(nutritionCoreFr['nutrition.details.note'], 'Porridge');

    await tap(tNutrition('fr', 'nutrition.details.logMultiple', { count: 2 }));
    expect(onLog).toHaveBeenCalledTimes(1);
    const logged = onLog.mock.calls[0]![0];
    expect(logged.logDates).toEqual(['2026-09-15', '2026-09-16']);
    expect(logged.grams).toBe(25);
    expect(logged.nutrients.energy_kcal).toEqual({ value: 95, unit: 'kcal' });
    expect(logged.nutrients.vitamin_d).toBeUndefined();
    expect(logged.note).toBe('Porridge');

    // Report error workflow (§60)
    await tap(nutritionCoreFr['nutrition.details.reportToggle']);
    await tap(nutritionCoreFr['nutrition.reportReason.INCORRECT_MACROS']);
    await typeText(
      nutritionCoreFr['nutrition.details.reportComment'],
      'Protéines indiquées à 12g sur le paquet',
    );
    await tap(nutritionCoreFr['nutrition.details.reportSubmit']);
    expect(onReportError).toHaveBeenCalledWith(
      'INCORRECT_MACROS',
      'Protéines indiquées à 12g sur le paquet',
    );
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.details.reportSent'],
    );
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

    // Search input has autoFocus, triggers search and clear resets
    expect(
      findField(nutritionCoreFr['nutrition.search.placeholder'])?.props
        .autoFocus,
    ).toBe(true);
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

    // Manual barcode lookup miss -> shows not-found message and Create CTA with barcode
    await typeText(
      nutritionCoreFr['nutrition.search.barcodeLabel'],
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
      nutritionCoreEn['nutrition.search.barcodeLabel'],
      '3017620422003',
    );
    await tap(nutritionCoreEn['nutrition.search.barcodeSubmit']);
    expect(onSelectFood).toHaveBeenCalledWith(SAMPLE_FOOD);
  });
});

describe('DiaryView UI', () => {
  it('handles date navigation, custom meal slot creation, copy-yesterday, timestamps toggle, private note save, and bulk operations', async () => {
    const onChangeDate = vi.fn();
    const onCreateMealSlot = vi.fn();
    const onCopyFromYesterday = vi.fn();
    const onToggleHideTimestamps = vi.fn();
    const onSaveNote = vi.fn();
    const onBulkDelete = vi.fn();
    const onBulkMove = vi.fn();
    const onLogFood = vi.fn();

    const notes: FoodNote[] = [
      {
        id: '00000000-0000-4000-8000-000000000301',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        diaryDate: '2026-09-15',
        mealSlotId: null,
        content: 'Bonne énergie',
        isPrivate: true,
      },
    ];

    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-16"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        notes={notes}
        loggedDates={['2026-09-15']}
        searchResults={[SAMPLE_FOOD]}
        searchDebounceMs={0}
        locale="fr"
        onChangeDate={onChangeDate}
        onCreateMealSlot={onCreateMealSlot}
        onCopyFromYesterday={onCopyFromYesterday}
        onToggleHideTimestamps={onToggleHideTimestamps}
        onSaveNote={onSaveNote}
        onBulkDelete={onBulkDelete}
        onBulkMove={onBulkMove}
        onLogFood={onLogFood}
      />,
    );

    // Summary includes fiber when present and entry count
    expect(allText()).toContain('437.5 kcal');
    expect(allText()).toContain('Fib 5g');
    expect(allText()).toContain(
      tNutrition('fr', 'nutrition.diary.entriesCount', { count: 2 }),
    );
    expect(allText()).toContain('08:15');

    // Date navigation: prev, next, today
    await tap(nutritionCoreFr['nutrition.diary.prevDay']);
    expect(onChangeDate).toHaveBeenCalledWith('2026-09-14');
    await tap(nutritionCoreFr['nutrition.diary.nextDay']);
    expect(onChangeDate).toHaveBeenCalledWith('2026-09-16');
    await tap(nutritionCoreFr['nutrition.diary.today']);
    expect(onChangeDate).toHaveBeenCalledWith('2026-09-16');

    // Timestamps hide toggle (§67)
    await tap('Options du jour');
    await tap(nutritionCoreFr['nutrition.diary.hideTimestamps']);
    expect(onToggleHideTimestamps).toHaveBeenCalledWith(true);
    expect(allText()).not.toContain('08:15');

    // Copy from yesterday (§63)
    await tap(`Options · ${MEAL_SLOTS[0]!.label}`);
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotSameAsYesterday']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(onCopyFromYesterday).toHaveBeenCalledWith(MEAL_SLOTS[0]!.id);

    // Custom meal slot creation (§39)
    await tap(nutritionCoreFr['nutrition.diary.addSlot']);
    await typeText(
      nutritionCoreFr['nutrition.diary.newSlotLabel'],
      'Post-entraînement',
    );
    await tap(nutritionCoreFr['nutrition.diary.createSlot']);
    expect(onCreateMealSlot).toHaveBeenCalledWith('Post-entraînement');

    await tap(nutritionCoreFr['nutrition.diary.privateNoteTitle']);
    // Private daily note (§68)
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.diary.privateNoteBadge'],
    );
    await typeText(
      nutritionCoreFr['nutrition.diary.privateNoteTitle'],
      'Hydratation ok',
    );
    await tap(nutritionCoreFr['nutrition.diary.privateNoteSave']);
    expect(onSaveNote).toHaveBeenCalledWith('Hydratation ok', null);

    // Bulk selection mode (§66): actions disabled at 0 selected
    await tap('Options du jour');
    await tap(nutritionCoreFr['nutrition.diary.bulkSelect']);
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
    await tap('Options du jour');
    await tap(nutritionCoreFr['nutrition.diary.bulkSelect']);
    await tap(
      `${nutritionCoreFr['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[0]!.name}`,
    );
    await tap(nutritionCoreFr['nutrition.diary.bulkDelete']);
    expect(onBulkDelete).toHaveBeenCalledWith([SAMPLE_ENTRIES[0]!.id]);

    // Sub-view switching: Add food -> FoodSearch -> FoodDetails -> Log -> back to Diary
    await tap(
      `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(allText()).toContain(nutritionCoreFr['nutrition.search.title']);
    await tap(SAMPLE_FOOD.name);
    expect(allText()).toContain(nutritionCoreFr['nutrition.details.macros']);
    await tap(nutritionCoreFr['nutrition.details.log']);
    expect(onLogFood).toHaveBeenCalledTimes(1);
    expect(allText()).toContain(
      nutritionCoreFr['nutrition.diary.summaryTitle'],
    );
  });

  it('respects per-entry timestampHidden and supports bulk copy & bulk duplicate', async () => {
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

    // Entry 0 has timestampHidden=true (08:15 hidden), Entry 1 shows 12:45
    expect(allText()).not.toContain('08:15');
    expect(allText()).toContain('12:45');

    // Bulk copy
    await tap('Day options');
    await tap(nutritionCoreEn['nutrition.diary.bulkSelect']);
    await tap(
      `${nutritionCoreEn['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[1]!.name}`,
    );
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
    await tap('Day options');
    await tap(nutritionCoreEn['nutrition.diary.bulkSelect']);
    await tap(
      `${nutritionCoreEn['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[1]!.name}`,
    );
    await tap(nutritionCoreEn['nutrition.diary.bulkDuplicate']);
    expect(onBulkDuplicate).toHaveBeenCalledWith([SAMPLE_ENTRIES[1]!.id]);
  });

  it('lets users choose target meal slot in bulk copy and save a filled slot directly as a saved meal', async () => {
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

    // Direct "Enregistrer ce repas" action on filled slot
    await tap(
      `${nutritionCoreFr['nutrition.diary.saveAsMeal']} · ${MEAL_SLOTS[0]!.label}`,
    );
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
    await tap('Options du jour');
    await tap(nutritionCoreFr['nutrition.diary.bulkSelect']);
    await tap(
      `${nutritionCoreFr['nutrition.diary.entrySelect']} · ${SAMPLE_ENTRIES[0]!.name}`,
    );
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

  it('exposes a 1-tap scan-barcode icon button in the header and keeps compact chips >= 44pt', async () => {
    await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={MEAL_SLOTS}
        entries={SAMPLE_ENTRIES}
        locale="fr"
        onChangeDate={vi.fn()}
        onSaveSlotAsSavedMeal={vi.fn()}
        onBarcodeLookup={vi.fn()}
      />,
    );

    const scanBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'diary-scan-barcode',
    );
    expect(scanBtn).toBeDefined();
    expect(scanBtn!.props.accessibilityLabel).toBe(
      nutritionCoreFr['nutrition.diary.scanBarcode'],
    );
    const scanStyles =
      typeof scanBtn!.props.style === 'function'
        ? scanBtn!.props.style({ pressed: false })
        : scanBtn!.props.style;
    expect(scanStyles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ width: 44, height: 44 }),
      ]),
    );

    // Save-as-meal chip meets WCAG >= 44pt height
    const saveChip = findButton(
      `${nutritionCoreFr['nutrition.diary.saveAsMeal']} · ${MEAL_SLOTS[0]!.label}`,
    );
    expect(saveChip).toBeDefined();
    expect(saveChip!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );

    // 1-tap opens FoodSearch with barcode scanner modal open
    await act(async () => {
      await scanBtn!.props.onPress();
    });
    expect(nodes('Modal').some((m) => m.props.visible === true)).toBe(true);
  });
});
