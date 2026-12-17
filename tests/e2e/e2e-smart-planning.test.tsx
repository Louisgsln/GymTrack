import { renderedText } from '../helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MealScanView } from '../../src/features/smartLogging/MealScanView';
import { VoiceLogView } from '../../src/features/smartLogging/VoiceLogView';
import { smartLoggingFr } from '../../src/i18n/smartLogging';
import type {
  MealVisionProvider,
  MealVisionResult,
} from '../../src/providers/smartLogging';
import { createAiSmartHealthServices } from '../../src/services/aiSmartHealth';
import type { DayDiaryView } from '../../src/services/nutritionDiary';
import { setup } from '../helpers/database';

const allDiaryEntries = (diary: DayDiaryView) => [
  ...Object.values(diary.entriesBySlot).flat(),
  ...diary.unassignedEntries,
];

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  ActivityIndicator: 'ActivityIndicator',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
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
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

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

function createConfiguredMockVisionProvider(): MealVisionProvider {
  return {
    id: 'mock-vision-e2e',
    name: 'Mock Vision E2E',
    isConfigured: () => true,
    async analyzeMealPhoto(): Promise<MealVisionResult> {
      return {
        status: 'OK',
        providerId: 'mock-vision-e2e',
        isEstimate: true,
        items: [
          {
            rawLabel: 'grilled chicken breast',
            foodName: 'Chicken breast',
            quantity: 180,
            unit: 'g',
            estimatedGrams: 180,
            confidence: 0.91,
            confidenceLabel: 'HIGH',
          },
          {
            rawLabel: 'steamed broccoli',
            foodName: 'Broccoli',
            quantity: 120,
            unit: 'g',
            estimatedGrams: 120,
            confidence: 0.78,
            confidenceLabel: 'MEDIUM',
          },
        ],
      };
    },
  };
}

describe('§210–§211 & §213 E2E Smart Logging & Meal Planning', () => {
  it('§210 Voice Logging (FR & EN natural language -> mandatory review -> edit quantity & remove item -> confirm -> immutable snapshot)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-voice-'));
    const dbPath = join(dir, 'voice.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T12:00:00.000Z';
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const lunchSlot = slots.find((slot) => slot.key === 'LUNCH') ?? slots[0]!;

      // 1. Parse English natural language first to confirm bilingual FR/EN parsing
      const enProposal =
        await s.aiSmartHealth.smartLogging.transcribeAndParseVoice({
          manualTranscript: '200g chicken breast and 150g rice',
          locale: 'en',
          diaryDate: '2026-09-05',
          mealSlotId: lunchSlot.id,
        });
      expect(enProposal.requiresConfirmation).toBe(true);
      expect(enProposal.items.length).toBeGreaterThanOrEqual(2);
      // Nothing written to food_diary_entries before user confirmation!
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toEqual([]);

      // 2. Attempting confirmation with confirmed: false must fail and leave diary empty
      await expect(
        s.aiSmartHealth.smartLogging.confirmVoiceLog({
          proposal: enProposal,
          confirmed: false,
        }),
      ).rejects.toThrow();
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toEqual([]);

      // 3. Wire VoiceLogView UI for FR transcript -> edit quantity & remove an item -> confirm -> real SQLite log
      let confirmedEntryCount = 0;
      await act(async () => {
        root = create(
          <VoiceLogView
            locale="fr"
            diaryDate="2026-09-05"
            mealSlotId={lunchSlot.id}
            mealName={lunchSlot.label}
            onParseTranscript={(transcript) =>
              s!.aiSmartHealth.smartLogging.transcribeAndParseVoice({
                manualTranscript: transcript,
                locale: 'fr',
                diaryDate: '2026-09-05',
                mealSlotId: lunchSlot.id,
              })
            }
            onConfirmLog={async (payload) => {
              const res = await s!.aiSmartHealth.smartLogging.confirmVoiceLog({
                proposal: payload.proposal,
                editedItems: payload.editedItems,
                diaryDate: payload.diaryDate,
                mealSlotId: payload.mealSlotId,
                mealName: payload.mealName,
                confirmed: true,
                requestId: payload.requestId,
              });
              confirmedEntryCount = res.entries.length;
            }}
          />,
        );
      });

      await typeText(
        smartLoggingFr['smartLogging.voiceLog.transcriptLabel'],
        '200g poulet, 150g riz et 1 banane',
      );
      await tap(smartLoggingFr['smartLogging.voiceLog.parseButton']);

      // Proposal requires review; verify diary still empty before confirm
      expect(allText()).toContain(
        smartLoggingFr['smartLogging.common.reviewTitle'],
      );
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toEqual([]);

      // Edit quantity of the first parsed item (200 -> 250) and remove the last parsed item
      const qtyFields = nodes('TextInput').filter((n) =>
        String(n.props.accessibilityLabel ?? '').startsWith('Quantité pour '),
      );
      expect(qtyFields.length).toBeGreaterThanOrEqual(2);
      const firstQtyLabel = String(qtyFields[0]!.props.accessibilityLabel);
      await typeText(firstQtyLabel, '250');

      const removeBtns = nodes('Pressable').filter((n) =>
        String(n.props.accessibilityLabel ?? '').startsWith('Retirer '),
      );
      expect(removeBtns.length).toBeGreaterThanOrEqual(2);
      await tap(
        String(removeBtns[removeBtns.length - 1]!.props.accessibilityLabel),
      );

      // Confirm and log via UI
      await tap(smartLoggingFr['smartLogging.common.confirmAndLog']);
      expect(confirmedEntryCount).toBe(removeBtns.length - 1);

      const diaryAfterConfirm = await s.nutritionCore.getDayDiary('2026-09-05');
      const confirmedEntries = allDiaryEntries(diaryAfterConfirm);
      expect(confirmedEntries).toHaveLength(confirmedEntryCount);
      expect(diaryAfterConfirm.dayTotals.calories).toBeGreaterThan(200);
      expect(confirmedEntries[0]?.foodSnapshot?.calories).toBeGreaterThan(0);

      // Unmount, close, reopen on-disk SQLite v17 -> verify immutable snapshot persisted
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const reopened = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(reopened)).toHaveLength(confirmedEntryCount);
      expect(reopened.dayTotals.calories).toBe(
        diaryAfterConfirm.dayTotals.calories,
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§211 Meal Scan (mock vision provider -> temp image auto-purged post-scan -> mandatory review -> UI confirm -> logged)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-mealscan-'));
    const dbPath = join(dir, 'mealscan.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T13:00:00.000Z';
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const dinnerSlot =
        slots.find((slot) => slot.key === 'DINNER') ?? slots[0]!;

      const deletedUris: string[] = [];
      const mockVision = createConfiguredMockVisionProvider();
      const aiServices = createAiSmartHealthServices(
        s.repo,
        s.nutritionCore.catalog,
        {
          mealVisionProvider: mockVision,
          tempImageFileCleaner: async (uri) => {
            deletedUris.push(uri);
          },
        },
      );

      const tempUri = 'file:///tmp/gymtrack-scan-plate-001.jpg';
      let lastProposalPurged = false;
      let loggedCount = 0;

      await act(async () => {
        root = create(
          <MealScanView
            locale="fr"
            diaryDate="2026-09-05"
            mealSlotId={dinnerSlot.id}
            mealSlots={[dinnerSlot]}
            provider={mockVision}
            onCancel={vi.fn()}
            onPickPhoto={async () => ({
              uri: tempUri,
              mimeType: 'image/jpeg',
              byteSize: 48_000,
            })}
            onAnalyzePhoto={async (input) => {
              const proposal =
                await aiServices.smartLogging.scanMealPhoto(input);
              lastProposalPurged = proposal.tempImagePurged;
              return proposal;
            }}
            onConfirmLog={async (payload) => {
              const res = await aiServices.smartLogging.confirmMealScan({
                proposal: payload.proposal,
                editedItems: payload.editedItems,
                diaryDate: payload.diaryDate,
                mealSlotId: payload.mealSlotId,
                mealName: payload.mealName,
                confirmed: true,
                requestId: payload.requestId,
              });
              loggedCount = res.entries.length;
            }}
          />,
        );
      });

      // Picking only previews the image. Explicit analysis purges the temporary file.
      await tap(smartLoggingFr['smartLogging.mealScan.gallery']);
      expect(deletedUris).toEqual([]);
      expect(await aiServices.smartLogging.listTempImages()).toEqual([]);

      await tap(smartLoggingFr['smartLogging.mealScan.scanButton']);

      expect(lastProposalPurged).toBe(true);
      expect(deletedUris).toEqual([tempUri]);
      expect(await aiServices.smartLogging.listTempImages()).toEqual([]);

      // Verify temp_ai_images is NEVER queued in sync_queue (§179)
      const syncRows = await s.db.all<{ entity_type: string }>(
        'SELECT entity_type FROM sync_queue WHERE owner_id = ?',
        [ownerId],
      );
      expect(syncRows.some((r) => r.entity_type === 'temp_ai_images')).toBe(
        false,
      );

      // Verify mandatory review: nothing written to food_diary_entries before confirmation!
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toEqual([]);
      expect(allText()).toContain(smartLoggingFr['smartLogging.mealScan.hint']);

      // Confirm via UI -> logs both detected items into real SQLite food_diary_entries
      await tap(smartLoggingFr['smartLogging.mealScan.add']);
      expect(loggedCount).toBe(2);

      const diary = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(diary)).toHaveLength(2);
      expect(diary.dayTotals.calories).toBeGreaterThan(200);

      // Close & reopen on-disk SQLite v17 -> verify entries persisted and temp_ai_images remains empty
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toHaveLength(2);
      expect(await s.aiSmartHealth.smartLogging.listTempImages()).toEqual([]);
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§213 Meal Plan (3-day plan w/ allergen exclusion -> swap meal -> 1-click log from plan -> normalized grocery list subtracting pantry)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-mealplan-'));
    const dbPath = join(dir, 'mealplan.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T08:00:00.000Z';
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');

      // 1. Generate a 3-day meal plan excluding peanuts & shellfish
      const generated = await s.planningPhotos.mealPlanner.generate({
        name: 'Plan 3 jours équilibré sans arachides',
        startDate: '2026-09-05',
        daysCount: 3,
        targetCalories: 2200,
        targetProteinG: 165,
        targetCarbsG: 230,
        targetFatG: 65,
        mealsPerDay: 3,
        budgetLevel: 'MEDIUM',
        maxPrepMinutes: 30,
        allergensExcluded: ['peanuts', 'shellfish'],
        trainingDates: ['2026-09-05', '2026-09-07'],
        trainingDayCalorieDelta: 250,
        locale: 'fr',
      });

      expect(generated.days).toHaveLength(3);
      expect(generated.days[0]!.day.isTrainingDay).toBe(true);
      expect(generated.days[1]!.day.isTrainingDay).toBe(false);
      expect(generated.days[2]!.day.isTrainingDay).toBe(true);

      // Verify ZERO meals contain excluded allergens and macros are recalculated from real ingredients
      const allMeals = generated.days.flatMap((d) => d.meals);
      expect(allMeals).toHaveLength(9);
      for (const meal of allMeals) {
        const lowerTitle = meal.title.toLowerCase();
        expect(lowerTitle).not.toContain('peanut');
        expect(lowerTitle).not.toContain('arachide');
        expect(lowerTitle).not.toContain('shrimp');
        expect(lowerTitle).not.toContain('crevette');
        expect(meal.nutrients.energy_kcal?.value ?? 0).toBeGreaterThan(0);
        expect(meal.ingredients.length).toBeGreaterThan(0);
        const libraryItem = meal.sourceId
          ? s.planningPhotos.recipeLibrary.get(meal.sourceId)
          : null;
        if (libraryItem) {
          expect(libraryItem.allergens).not.toContain('peanuts');
          expect(libraryItem.allergens).not.toContain('shellfish');
        }
      }

      // 2. Swap Day 1 Lunch meal -> verify replacement & updated day totals
      const day1Lunch =
        generated.days[0]!.meals.find((m) => m.slotKey === 'LUNCH') ??
        generated.days[0]!.meals[1]!;
      const swapped = await s.planningPhotos.mealPlanner.swapMeal({
        mealId: day1Lunch.id,
        locale: 'fr',
      });
      expect(swapped.meal.id).toBe(day1Lunch.id);
      expect(swapped.meal.sourceId).not.toBe(day1Lunch.sourceId);
      expect(swapped.day.totals.calories).toBeGreaterThan(0);

      // 3. 1-click Log From Plan -> creates immutable diary entry idempotently
      const lunchSlot = slots.find((sl) => sl.key === 'LUNCH') ?? slots[0]!;
      const logReqId = `plan-log-${randomUUID()}`;
      const loggedMeal = await s.planningPhotos.mealPlanner.logMeal({
        mealId: swapped.meal.id,
        diaryDate: '2026-09-05',
        mealSlotId: lunchSlot.id,
        requestId: logReqId,
      });
      expect(loggedMeal.diaryEntry.name).toBe(swapped.meal.title);
      expect(loggedMeal.diaryEntry.nutrients.energy_kcal?.value).toBeCloseTo(
        swapped.meal.nutrients.energy_kcal?.value ?? 0,
        0,
      );

      // Repeat with same requestId -> idempotent, zero duplicate diary rows
      const loggedAgain = await s.planningPhotos.mealPlanner.logMeal({
        mealId: swapped.meal.id,
        diaryDate: '2026-09-05',
        mealSlotId: lunchSlot.id,
        requestId: logReqId,
      });
      expect(loggedAgain.diaryEntry.id).toBe(loggedMeal.diaryEntry.id);
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toHaveLength(1);

      // 4. Generate baseline grocery list (without pantry subtraction) to inspect aggregated totals
      const baselineGrocery =
        await s.planningPhotos.grocery.generateFromMealPlan({
          mealPlanId: generated.plan.id,
          name: 'Courses brutes 3 jours',
          excludePantry: false,
        });
      expect(baselineGrocery.items.length).toBeGreaterThan(0);

      // Pick a mass-unit item (g/kg) for partial pantry subtraction AND another item for full pantry coverage
      const massItem = baselineGrocery.items.find(
        (item) => item.unit === 'g' || item.unit === 'kg',
      );
      expect(massItem).toBeDefined();
      const fullCoverItem = baselineGrocery.items.find(
        (item) => item.id !== massItem!.id,
      );
      expect(fullCoverItem).toBeDefined();

      // Store half of `massItem` in pantry using kg/g cross-unit normalization, and 2× of `fullCoverItem`
      const massGrams =
        massItem!.unit === 'kg'
          ? massItem!.quantity * 1000
          : massItem!.quantity;
      const halfInKg = Math.max(0.05, Math.round((massGrams / 2) * 10) / 10000);
      await s.planningPhotos.pantry.upsert({
        name: massItem!.name,
        quantity: halfInKg,
        unit: 'kg',
        category: massItem!.category,
      });
      await s.planningPhotos.pantry.upsert({
        name: fullCoverItem!.name,
        quantity: fullCoverItem!.quantity * 2,
        unit: fullCoverItem!.unit,
        category: fullCoverItem!.category,
      });

      // 5. Generate grocery list WITH pantry subtraction -> fullCoverItem excluded, massItem reduced!
      const deductedGrocery =
        await s.planningPhotos.grocery.generateFromMealPlan({
          mealPlanId: generated.plan.id,
          name: 'Courses nettes 3 jours',
          excludePantry: true,
        });
      const stillHasFullCover = deductedGrocery.items.find(
        (item) => item.normalizedName === fullCoverItem!.normalizedName,
      );
      expect(stillHasFullCover).toBeUndefined();

      const reducedMass = deductedGrocery.items.find(
        (item) => item.normalizedName === massItem!.normalizedName,
      );
      if (reducedMass) {
        const reducedGrams =
          reducedMass.unit === 'kg'
            ? reducedMass.quantity * 1000
            : reducedMass.quantity;
        expect(reducedGrams).toBeLessThan(massGrams);
      }

      // 6. Close & reopen on-disk SQLite v17 -> verify plan, logged meal, grocery list, pantry & outbox persisted
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const persistedPlan = await s.planningPhotos.mealPlanner.getDetails(
        generated.plan.id,
      );
      expect(persistedPlan.days).toHaveLength(3);
      const persistedGrocery = await s.planningPhotos.grocery.getListWithItems(
        deductedGrocery.list.id,
      );
      expect(persistedGrocery.items.length).toBe(deductedGrocery.items.length);
      expect((await s.planningPhotos.pantry.list()).length).toBe(2);
      expect(
        allDiaryEntries(await s.nutritionCore.getDayDiary('2026-09-05')),
      ).toHaveLength(1);
      expect(
        (
          await s.db.all(
            'SELECT operation_id FROM sync_queue WHERE owner_id = ?',
            [ownerId],
          )
        ).length,
      ).toBeGreaterThanOrEqual(20);
    } finally {
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
