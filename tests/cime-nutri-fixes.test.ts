import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  localDiaryDate,
  nutrientTotals,
} from '../src/features/nutrition/calculations';
import {
  computeDiaryEntryEditPreview,
  entryHasMassOrVolumeReference,
  historyItemToCanonical,
} from '../src/features/nutrition/ConnectedDiaryView';
import {
  aggregateEntryTotals,
  computeEntryFromCanonicalFood,
  scaleCatalogFoodForEditor,
  summarizeDiaryEntries,
  type ProjectedFoodHistoryItem,
} from '../src/features/nutrition/diaryOperations';
import {
  boundedDamerauLevenshtein,
  getCachedFoodTextIndex,
} from '../src/features/nutrition/providers/matching';
import {
  getInternalFoodCatalogRef,
  INTERNAL_FOOD_CATALOG,
} from '../src/features/nutrition/providers/internal';
import { OpenFoodFactsProvider } from '../src/features/nutrition/providers/openFoodFacts';
import {
  DEFAULT_WATER_GOAL_ML,
  buildProgressOverviewBundle,
} from '../src/features/progress/overview';
import { DEFAULT_WATER_PREFS } from '../src/features/health/water';
import { scaleFoodForQuantity } from '../src/providers/smartLogging';
import {
  createCommunityGroup,
  listGroupMembers,
} from '../src/services/communityGroups';
import {
  getDailyAggregate,
  recomputeDailyAggregate,
} from '../src/services/dailyAggregates';
import {
  TheMealDbRecipeClient,
  mapTheMealDbMealToRecipe,
} from '../src/services/externalRecipeDb';
import { listExpiringPantryItems } from '../src/services/groceryList';
import {
  planMedicationReminders,
  saveMedicationPrefs,
  syncMedicationReminders,
  logMedicationDose,
  logSideEffect,
} from '../src/services/medicationTracking';
import type {
  DailyReminderScheduleRequest,
  ReminderNotificationAdapter,
} from '../src/services/loggingReminders';
import {
  quickAddNutrition,
  updateDiaryEntry,
  deleteDiaryEntry,
} from '../src/services/nutritionDiary';
import { saveNutritionGoal } from '../src/services/nutritionGoals';
import {
  ProgressPhotoService,
  type ProgressPhotoCopyResult,
  type ProgressPhotoFileStore,
} from '../src/services/progressPhotos';
import type {
  CanonicalFoodItem,
  DiaryEntry,
  MealSlot,
} from '../src/types/nutrition';
import { setup } from './helpers/database';

vi.mock('react-native', async () => ({
  ...(await import('./helpers/nativeSwipe')),
  BackHandler: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Text: 'Text',
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
}));

function makeServingFood(
  overrides: Partial<CanonicalFoodItem> = {},
): CanonicalFoodItem {
  return {
    id: 'food-serving-1',
    externalId: 'serving-1',
    provider: 'CUSTOM',
    name: 'Protein Scoop',
    baseQuantity: 1,
    baseUnit: 'serving',
    nutrients: {
      energy_kcal: { value: 120, unit: 'kcal' },
      protein: { value: 25, unit: 'g' },
      carbohydrates: { value: 3, unit: 'g' },
      fat: { value: 1, unit: 'g' },
    },
    servings: [
      {
        id: 'scoop-1',
        label: '1 scoop (30 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 30,
        isDefault: true,
      },
    ],
    qualityScore: 90,
    qualityLabel: 'PERSONAL',
    createdAt: '2026-09-05T12:00:00.000Z',
    updatedAt: '2026-09-05T12:00:00.000Z',
    ...overrides,
  };
}

describe('Cime Nutrition / Health / Progress / Planning / Social Fixes (NU-1..NU-21)', () => {
  it('NU-1: progress photo import succeeds when copy strips EXIF metadata (smaller sanitized size)', async () => {
    const sys = await setup();
    try {
      const jpegHeader = Uint8Array.from([
        0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      ]);
      const sanitizedBytes = Uint8Array.from([
        0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x02,
      ]);
      const stored = new Map<string, Uint8Array>();

      const files: ProgressPhotoFileStore = {
        async inspect(uri: string) {
          if (uri === 'file:///raw-exif.jpg') {
            return { size: 4096, header: jpegHeader };
          }
          const bytes = stored.get(uri);
          if (!bytes) throw new Error('missing');
          return { size: bytes.byteLength, header: bytes };
        },
        uri(ownerId, photoId, ext) {
          return `file:///vault/${ownerId}/${photoId}.${ext}`;
        },
        async copy(_sourceUri, ownerId, photoId, ext) {
          const localUri = `file:///vault/${ownerId}/${photoId}.${ext}`;
          stored.set(localUri, sanitizedBytes);
          const result: ProgressPhotoCopyResult = {
            localUri,
            mimeType: 'image/jpeg',
            byteSize: sanitizedBytes.byteLength,
            sha256: 'sanitized-sha',
          };
          return result;
        },
        async get(ownerId, photoId, ext) {
          const uri = `file:///vault/${ownerId}/${photoId}.${ext}`;
          const bytes = stored.get(uri);
          return bytes ? { uri, size: bytes.byteLength } : null;
        },
        async remove(ownerId, photoId, ext) {
          stored.delete(`file:///vault/${ownerId}/${photoId}.${ext}`);
        },
      };

      const svc = new ProgressPhotoService(sys.repo, files);
      const imported = await svc.addProgressPhoto({
        source: { uri: 'file:///raw-exif.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      });
      expect(imported.photo.byteSize).toBe(sanitizedBytes.byteLength);
      expect(imported.localUri).toContain('.jpg');

      const listed = await svc.listProgressPhotos();
      expect(listed).toHaveLength(1);
      expect(listed[0]?.localUri).toBe(imported.localUri);
    } finally {
      sys.close();
    }
  });

  it('NU-2: mapTheMealDbMealToRecipe clamps tiny quantities and skips malformed meals without aborting search', async () => {
    const tinyFractionMeal = mapTheMealDbMealToRecipe({
      idMeal: '90001',
      strMeal: 'Tiny Spice Bowl',
      strCategory: 'Chicken',
      strArea: 'French',
      strInstructions: 'A'.repeat(1500),
      strIngredient1: 'Chicken breast',
      strMeasure1: '1/1000 tsp',
    });
    expect(tinyFractionMeal).not.toBeNull();
    expect(tinyFractionMeal!.ingredients[0]!.quantity).toBeGreaterThanOrEqual(
      0.01,
    );
    expect(tinyFractionMeal!.instructionsEn[0]!.length).toBeLessThanOrEqual(
      1000,
    );

    const client = new TheMealDbRecipeClient({
      fetchFn: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            meals: [
              // Malformed meal with empty title / no ingredients
              { idMeal: 'bad-1', strMeal: '   ', strIngredient1: '' },
              // Valid meal with tiny fraction
              {
                idMeal: '90002',
                strMeal: 'Grilled Chicken Salad',
                strCategory: 'Chicken',
                strInstructions: 'Season chicken.\nGrill and slice.',
                strIngredient1: 'Chicken breast',
                strMeasure1: '200 g',
                strIngredient2: 'Saffron',
                strMeasure2: '1/500 tsp',
              },
            ],
          }),
        }) as unknown as Response,
    });
    const res = await client.search('chicken');
    expect(res.status).toBe('OK');
    expect(res.recipes).toHaveLength(1);
    expect(res.recipes[0]?.title).toBe('Grilled Chicken Salad');
  });

  it('NU-3: diary entry edit preview refuses mass/volume 100x scaling when entry has no mass/volume reference', () => {
    const quickAddEntry: DiaryEntry = {
      id: randomUUID(),
      ownerId: randomUUID(),
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      diaryDate: '2026-09-05',
      meal: 'Lunch',
      name: 'Quick Add',
      grams: null,
      source: 'QUICK_ADD',
      foodId: null,
      nutrients: {
        energy_kcal: { value: 250, unit: 'kcal' },
        protein: { value: 20, unit: 'g' },
      },
      loggedAt: '2026-09-05T12:00:00.000Z',
      deletedAt: null,
      servings: 1,
      servingDescription: '1 scoop',
    };

    expect(entryHasMassOrVolumeReference(quickAddEntry)).toBe(false);
    // Even if called with 'g' and qty '2', it must scale in serving mode (2x), not 2/1 with gram conversion
    const preview = computeDiaryEntryEditPreview(quickAddEntry, '2', 'g', 'en');
    expect(preview).not.toBeNull();
    expect(preview!.nutrients.energy_kcal?.value).toBe(500);
    expect(preview!.grams).toBeNull();
    expect(preview!.servings).toBe(2);

    // An entry WITH grams still scales cleanly in 'g' mode
    const gramEntry: DiaryEntry = {
      ...quickAddEntry,
      grams: 100,
      servingDescription: '100 g',
    };
    expect(entryHasMassOrVolumeReference(gramEntry)).toBe(true);
    const gramPreview = computeDiaryEntryEditPreview(
      gramEntry,
      '150',
      'g',
      'en',
    );
    expect(gramPreview!.nutrients.energy_kcal?.value).toBe(375);
    expect(gramPreview!.grams).toBe(150);
  });

  it('NU-4: scaleCatalogFoodForEditor converts baseUnit=serving via gramWeight or serving count without 100x blowup', () => {
    const scoopWithWeight = makeServingFood();
    const scaledGrams = scaleCatalogFoodForEditor(scoopWithWeight, 60, true);
    expect(scaledGrams.nutrients.energy_kcal?.value).toBeCloseTo(240, 5);
    expect(scaledGrams.servingDescription).toBe('60 g');
    expect(scaledGrams.gramWeight).toBe(60);

    const barNoWeight = makeServingFood({
      name: 'Protein Bar',
      servings: [
        {
          id: 'bar-1',
          label: '1 bar',
          unit: 'serving',
          amount: 1,
          isDefault: true,
        },
      ],
    });
    // Untouched default '100' input must NOT scale by 100 servings
    const untouched = scaleCatalogFoodForEditor(barNoWeight, 100, false);
    expect(untouched.nutrients.energy_kcal?.value).toBe(120);
    expect(untouched.servingDescription).toBe('1 serving');

    // Explicitly typed '2' scales by 2 servings
    const explicit = scaleCatalogFoodForEditor(barNoWeight, 2, true);
    expect(explicit.nutrients.energy_kcal?.value).toBe(240);
    expect(explicit.servingDescription).toBe('2 serving');
  });

  it('NU-5: Smart Logging scaleFoodForQuantity converts grams/ml via serving weight/volume for baseUnit=serving foods', () => {
    const scoop = makeServingFood();
    const resGrams = scaleFoodForQuantity(scoop, 60, 'g');
    expect(resGrams.nutrients.energy_kcal?.value).toBeCloseTo(240, 5);
    expect(resGrams.nutrients.protein?.value).toBeCloseTo(50, 5);

    const noWeightServing = makeServingFood({
      servings: [
        {
          id: 'bar-1',
          label: '1 bar',
          unit: 'serving',
          amount: 1,
          isDefault: true,
        },
      ],
    });
    // Falls back to 1 serving instead of multiplying by 150
    const resFallback = scaleFoodForQuantity(noWeightServing, 150, 'g');
    expect(resFallback.nutrients.energy_kcal?.value).toBe(120);

    const liquidServing = makeServingFood({
      servings: [
        {
          id: 'bottle-1',
          label: '1 bottle (250 ml)',
          unit: 'serving',
          amount: 1,
          mlVolume: 250,
          isDefault: true,
        },
      ],
    });
    const resMl = scaleFoodForQuantity(liquidServing, 500, 'ml');
    expect(resMl.nutrients.energy_kcal?.value).toBeCloseTo(240, 5);
  });

  it('NU-6: saveNutritionGoal preserves unspecified optional fields (sugarG, saturatedFatG, customDashboardNutrients) on update', async () => {
    const sys = await setup();
    try {
      const initial = await saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
        mode: 'GRAMS',
        targetCalories: 2200,
        proteinG: 165,
        carbsG: 220,
        fatG: 73,
        sugarG: 45,
        saturatedFatG: 20,
        dashboardMode: 'CUSTOM',
        customDashboardNutrients: ['fiber', 'sodium', 'iron'],
      });
      expect(initial.sugarG).toBe(45);
      expect(initial.saturatedFatG).toBe(20);
      expect(initial.customDashboardNutrients).toEqual([
        'fiber',
        'sodium',
        'iron',
      ]);

      // Updating calories without passing sugarG/saturatedFatG/customDashboardNutrients preserves them
      const updated = await saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
        id: initial.id,
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
      });
      expect(updated.targetCalories).toBe(2400);
      expect(updated.sugarG).toBe(45);
      expect(updated.saturatedFatG).toBe(20);
      expect(updated.customDashboardNutrients).toEqual([
        'fiber',
        'sodium',
        'iron',
      ]);
    } finally {
      sys.close();
    }
  });

  it('NU-7: resolveServingScale handles g servings without gramWeight and mlVolume on baseUnit=serving foods', () => {
    const servingFood = makeServingFood({
      servings: [
        {
          id: 'default-scoop',
          label: '1 scoop (30 g)',
          unit: 'serving',
          amount: 1,
          gramWeight: 30,
          isDefault: true,
        },
        {
          id: 'half-grams',
          label: '15 g',
          unit: 'g',
          amount: 15,
        },
      ],
    });
    const computed = computeEntryFromCanonicalFood(
      servingFood,
      'half-grams',
      1,
    );
    expect(computed.nutrients.energy_kcal?.value).toBeCloseTo(60, 5);
    expect(computed.grams).toBe(15);

    const liquidServingFood = makeServingFood({
      servings: [
        {
          id: 'bottle-250',
          label: '1 bottle (250 ml)',
          unit: 'serving',
          amount: 1,
          mlVolume: 250,
          isDefault: true,
        },
        {
          id: 'half-bottle',
          label: '125 ml',
          unit: 'ml',
          amount: 125,
          mlVolume: 125,
        },
      ],
    });
    const computedLiquid = computeEntryFromCanonicalFood(
      liquidServingFood,
      'half-bottle',
      1,
    );
    expect(computedLiquid.nutrients.energy_kcal?.value).toBeCloseTo(60, 5);
  });

  it('NU-8: historyItemToCanonical infers ml and serving baseUnit when lastGrams is null', () => {
    const emptyCatalog = new Map<string, CanonicalFoodItem>();
    const liquidHistory: ProjectedFoodHistoryItem = {
      foodKey: 'CUSTOM:oat-milk',
      foodId: 'oat-milk',
      externalId: 'oat-milk',
      provider: 'CUSTOM',
      barcode: null,
      name: 'Oat Milk',
      brand: null,
      qualityLabel: 'PERSONAL',
      source: 'CUSTOM',
      lastLoggedAt: '2026-09-05T08:00:00.000Z',
      lastDiaryDate: '2026-09-05',
      lastServingId: 'cup-250',
      lastServings: 1,
      lastServingDescription: '250 ml',
      lastGrams: null,
      lastNutrients: { energy_kcal: { value: 110, unit: 'kcal' } },
      frequency: 3,
    };
    const canonicalLiquid = historyItemToCanonical(liquidHistory, emptyCatalog);
    expect(canonicalLiquid.baseUnit).toBe('ml');
    expect(canonicalLiquid.baseQuantity).toBe(250);
    expect(canonicalLiquid.servings[0]?.mlVolume).toBe(250);

    const servingHistory: ProjectedFoodHistoryItem = {
      ...liquidHistory,
      foodKey: 'CUSTOM:whey-scoop',
      name: 'Whey Scoop',
      lastServingDescription: '1 scoop',
    };
    const canonicalServing = historyItemToCanonical(
      servingHistory,
      emptyCatalog,
    );
    expect(canonicalServing.baseUnit).toBe('serving');
    expect(canonicalServing.baseQuantity).toBe(1);
  });

  it('NU-9: summarizeDiaryEntries includes ALL orphaned-slot entries in unassignedTotals', () => {
    const activeSlot: MealSlot = {
      id: randomUUID(),
      ownerId: randomUUID(),
      revision: 1,
      createdAt: '2026-09-05T00:00:00.000Z',
      updatedAt: '2026-09-05T00:00:00.000Z',
      key: 'BREAKFAST',
      label: 'Breakfast',
      position: 0,
      isDefault: true,
    };
    const orphanedSlotId = randomUUID();
    const makeEntry = (kcal: number): DiaryEntry => ({
      id: randomUUID(),
      ownerId: activeSlot.ownerId,
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      diaryDate: '2026-09-05',
      meal: 'Deleted Slot',
      name: `Item ${kcal}`,
      grams: 100,
      source: 'QUICK_ADD',
      foodId: null,
      nutrients: { energy_kcal: { value: kcal, unit: 'kcal' } },
      loggedAt: '2026-09-05T12:00:00.000Z',
      deletedAt: null,
      mealSlotId: orphanedSlotId,
    });

    const summary = summarizeDiaryEntries(
      [makeEntry(100), makeEntry(200), makeEntry(300)],
      [activeSlot],
    );
    expect(summary.unassignedTotals.entryCount).toBe(3);
    expect(summary.unassignedTotals.calories).toBe(600);
    expect(summary.dayTotals.calories).toBe(600);
  });

  it('NU-10: medication weekday reminders carry weekday on each DailyReminderScheduleRequest', async () => {
    const sys = await setup();
    try {
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
        medicationLabel: 'Vitamin D',
        reminderTime: '08:30',
        reminderDaysOfWeek: ['MON', 'WED', 'FRI'],
      });
      const planned = planMedicationReminders(
        sys.ownerId,
        {
          enabled: true,
          nonMedicalAcknowledged: true,
          medicationLabel: 'Vitamin D',
          reminderTime: '08:30',
          reminderDaysOfWeek: ['MON', 'WED', 'FRI'],
        },
        'en',
      );
      expect(planned.planned.map((r) => r.weekday)).toEqual([
        'MON',
        'WED',
        'FRI',
      ]);

      const scheduled: DailyReminderScheduleRequest[] = [];
      const adapter: ReminderNotificationAdapter = {
        getPermissionStatus: async () => 'granted',
        scheduleDailyReminder: async (req) => {
          scheduled.push(req);
        },
        cancelAllReminders: async () => {},
      };
      const syncRes = await syncMedicationReminders(
        sys.db,
        sys.ownerId,
        adapter,
      );
      expect(syncRes.status).toBe('scheduled');
      expect(scheduled.map((r) => r.weekday)).toEqual(['MON', 'WED', 'FRI']);
    } finally {
      sys.close();
    }
  });

  it('NU-11: Progress Overview default water goal matches DEFAULT_WATER_PREFS (2500 mL)', () => {
    expect(DEFAULT_WATER_GOAL_ML).toBe(2500);
    expect(DEFAULT_WATER_GOAL_ML).toBe(DEFAULT_WATER_PREFS.dailyGoalMl);
  });

  it('NU-12: localDiaryDate is used instead of UTC slice(0, 10) for medication, side effects, and pantry expiry', async () => {
    const sys = await setup();
    try {
      await saveMedicationPrefs(sys.db, sys.ownerId, {
        enabled: true,
        nonMedicalAcknowledged: true,
      });
      const localLateNight = new Date(2026, 8, 5, 0, 30, 0); // 00:30 local on 2026-09-05
      const expectedLocalDate = localDiaryDate(localLateNight);
      const iso = localLateNight.toISOString();

      const dose = await logMedicationDose(sys.db, sys.repo, sys.ownerId, {
        medicationName: 'Med A',
        category: 'OTHER_OPTIONAL',
        doseValue: 1,
        doseUnit: 'tablet',
        takenAt: iso,
      });
      expect(dose.diaryDate).toBe(expectedLocalDate);

      const effect = await logSideEffect(sys.db, sys.repo, sys.ownerId, {
        symptom: 'FATIGUE',
        severity: 2,
        loggedAt: iso,
      });
      expect(effect.diaryDate).toBe(expectedLocalDate);

      // Pantry referenceDate passed as Date object uses local calendar date
      const expiring = await listExpiringPantryItems(
        sys.repo,
        sys.ownerId,
        7,
        localLateNight,
      );
      expect(expiring).toEqual([]);
    } finally {
      sys.close();
    }
  });

  it('NU-13: daily_aggregates cache is invalidated on food diary mutations and recomputed on read', async () => {
    const sys = await setup();
    try {
      const date = '2026-09-05';
      // Prime cached aggregate at 0 kcal
      const initial = await recomputeDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date,
      );
      expect(initial.calories).toBe(0);

      // Add a food diary entry -> cache must be invalidated
      const created = await quickAddNutrition(sys.db, sys.repo, sys.ownerId, {
        diaryDate: date,
        calories: 500,
        protein: 40,
        carbs: 50,
        fat: 15,
      });
      const afterCreate = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date,
      );
      expect(afterCreate?.calories).toBe(500);
      expect(afterCreate?.proteinG).toBe(40);

      // Update entry -> cache invalidated & recomputed
      await updateDiaryEntry(sys.repo, sys.ownerId, created.id, {
        nutrients: {
          energy_kcal: { value: 750, unit: 'kcal' },
          protein: { value: 55, unit: 'g' },
          carbohydrates: { value: 60, unit: 'g' },
          fat: { value: 20, unit: 'g' },
        },
      });
      const afterUpdate = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date,
      );
      expect(afterUpdate?.calories).toBe(750);

      // Delete entry -> cache invalidated & recomputed to 0
      await deleteDiaryEntry(sys.repo, sys.ownerId, created.id);
      const afterDelete = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date,
      );
      expect(afterDelete?.calories).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('NU-14: nutrientTotals & aggregateEntryTotals normalize energy_kj->kcal, salt->sodium, and kJ/kcal while rejecting kcal+g', () => {
    // Mixed energy_kcal + energy_kj and sodium + salt
    const totals = nutrientTotals([
      {
        energy_kcal: { value: 200, unit: 'kcal' },
        sodium: { value: 500, unit: 'mg' },
      },
      {
        energy_kj: { value: 418.4, unit: 'kJ' },
        salt: { value: 1, unit: 'g' },
      },
    ]);
    expect(totals.energy_kcal?.value).toBeCloseTo(300, 4);
    expect(totals.sodium?.value).toBeCloseTo(900, 4);

    // Mixed kJ and kcal under the same key
    const mixedEnergy = nutrientTotals([
      { energy_kcal: { value: 100, unit: 'kcal' } },
      { energy_kcal: { value: 418.4, unit: 'kJ' } },
    ]);
    expect(mixedEnergy.energy_kcal?.value).toBeCloseTo(200, 4);

    // Genuinely incompatible dimensions still throw INCOMPATIBLE_NUTRIENT_UNITS
    expect(() =>
      nutrientTotals([
        { x: { value: 10, unit: 'kcal' } },
        { x: { value: 10, unit: 'g' } },
      ]),
    ).toThrow('INCOMPATIBLE_NUTRIENT_UNITS');

    // aggregateEntryTotals picks up energy_kj and salt fallbacks
    const entryWithKjAndSalt: DiaryEntry = {
      id: randomUUID(),
      ownerId: randomUUID(),
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      diaryDate: '2026-09-05',
      meal: 'Lunch',
      name: 'EU Label Food',
      grams: 100,
      source: 'PROVIDER',
      foodId: null,
      nutrients: {
        energy_kj: { value: 836.8, unit: 'kJ' },
        salt: { value: 2, unit: 'g' },
      },
      loggedAt: '2026-09-05T12:00:00.000Z',
      deletedAt: null,
    };
    const agg = aggregateEntryTotals([entryWithKjAndSalt]);
    expect(agg.calories).toBeCloseTo(200, 4);
    expect(agg.sodium).toBeCloseTo(800, 4);
  });

  it('NU-15 & NU-16: ConnectedSocialView copies shared meals to shareLookupDate with progress invalidation & editors debounce catalog search', async () => {
    const fs = await import('node:fs');
    const socialSource = fs.readFileSync(
      'src/features/social/ConnectedSocialView.tsx',
      'utf8',
    );
    expect(socialSource).toContain('targetDate: resolvedShareTargetDate');
    expect(socialSource).toContain('isValidDiaryDate(shareLookupDate.trim())');
    expect(socialSource).toContain(
      "queryClient.invalidateQueries({ queryKey: ['progress'] })",
    );

    const diarySource = fs.readFileSync(
      'src/features/nutrition/ConnectedDiaryView.tsx',
      'utf8',
    );
    expect(diarySource).toContain('smSearchSeqRef');
    expect(diarySource).toContain('smSearchTimerRef');

    const recipeSource = fs.readFileSync(
      'src/features/nutrition/RecipeEditor.tsx',
      'utf8',
    );
    expect(recipeSource).toContain('catalogSearchTimerRef');
    expect(recipeSource).toContain('catalogSearchSeqRef');
  });

  it('NU-17: buildProgressOverviewBundle computes overview, weeklyDigest, and foodGroupInsights in one pass', async () => {
    const sys = await setup();
    try {
      await quickAddNutrition(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-05',
        calories: 600,
        protein: 50,
        carbs: 60,
        fat: 15,
      });
      const bundle = await buildProgressOverviewBundle(sys.repo, sys.ownerId, {
        referenceDate: '2026-09-05',
        periodDays: 30,
      });
      expect(bundle.overview.averageCalories7d).toBe(600);
      expect(bundle.overview.waterGoalMl).toBe(2500);
      expect(bundle.weeklyDigest.averageCalories).toBe(600);
      expect(bundle.foodGroupInsights.length).toBeGreaterThan(0);
    } finally {
      sys.close();
    }
  });

  it('NU-20: lazy internal catalog, reusable DL buffers, memoized FoodTextIndex, and single-txn OFF cache', async () => {
    expect(getInternalFoodCatalogRef().length).toBeGreaterThan(20);
    expect(INTERNAL_FOOD_CATALOG.length).toBe(
      getInternalFoodCatalogRef().length,
    );

    expect(boundedDamerauLevenshtein('poulet', 'poulte', 2)).toBe(1);
    expect(boundedDamerauLevenshtein('poulet', 'banane', 1)).toBe(2);

    const food = makeServingFood();
    const idx1 = getCachedFoodTextIndex(food);
    const idx2 = getCachedFoodTextIndex(food);
    expect(idx1).toBe(idx2);

    // OFF search caches all results in a single transaction and respects signal.aborted
    const sys = await setup();
    try {
      const txSpy = vi.spyOn(sys.db, 'transaction');
      const provider = new OpenFoodFactsProvider({
        cacheDb: sys.db,
        fetchFn: async () =>
          ({
            ok: true,
            status: 200,
            json: async () => ({
              hits: [
                {
                  code: '3017620422003',
                  product_name: 'Sample Product 1',
                  nutriments: {
                    'energy-kcal_100g': 200,
                    proteins_100g: 10,
                    carbohydrates_100g: 20,
                    fat_100g: 5,
                  },
                },
                {
                  code: '3017620422004',
                  product_name: 'Sample Product 2',
                  nutriments: {
                    'energy-kcal_100g': 250,
                    proteins_100g: 12,
                    carbohydrates_100g: 25,
                    fat_100g: 8,
                  },
                },
              ],
            }),
          }) as unknown as Response,
      });
      const res = await provider.search('sample', { limit: 10 });
      expect(res.status).toBe('OK');
      expect(res.data).toHaveLength(2);
      expect(txSpy).toHaveBeenCalledTimes(1);
    } finally {
      sys.close();
    }
  });

  it('NU-21: communityGroups.listGroupMembers queries group_members filtered by group_id without full-table scan', async () => {
    const sys = await setup();
    try {
      const g1 = await createCommunityGroup(sys.db, sys.repo, sys.ownerId, {
        name: 'Runners',
        visibility: 'PUBLIC',
      });
      const g2 = await createCommunityGroup(sys.db, sys.repo, sys.ownerId, {
        name: 'Lifters',
        visibility: 'PUBLIC',
      });
      const allSpy = vi.spyOn(sys.db, 'all');
      const members = await listGroupMembers(
        sys.repo,
        sys.ownerId,
        g1.group.id,
      );
      expect(members).toHaveLength(1);
      expect(members[0]?.groupId).toBe(g1.group.id);
      expect(g2.group.id).not.toBe(g1.group.id);
      const memberQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('group_members'),
      );
      expect(memberQueries.length).toBeGreaterThan(0);
      expect(
        memberQueries.every(([sql]) => String(sql).includes('group_id = ?')),
      ).toBe(true);
    } finally {
      sys.close();
    }
  });
});
