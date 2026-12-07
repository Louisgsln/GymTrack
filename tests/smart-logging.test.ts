import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LocalFoodTextParser,
  UnconfiguredMealVisionProvider,
  UnconfiguredSpeechProvider,
  rescaleSmartLogItemQuantity,
  type MealVisionProvider,
  type SpeechProvider,
} from '../src/providers/smartLogging';
import {
  confirmMealScanProposal,
  listTempAiImages,
  purgeExpiredTempAiImages,
  registerTempAiImage,
  scanMealPhoto,
  smartLogReceiptKey,
} from '../src/services/mealScan';
import {
  confirmVoiceLogProposal,
  transcribeAndParseVoiceMeal,
} from '../src/services/voiceLogging';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

const OTHER_OWNER_ID = '00000000-0000-4000-8000-000000000099';
const DIARY_DATE = '2026-09-18';
const BASE_NOW = '2026-09-18T12:00:00.000Z';

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
  vi.restoreAllMocks();
});

async function createEnv() {
  const env = await setup(':memory:');
  env.clock.value = BASE_NOW;
  cleanups.push(env.close);
  return env;
}

describe('Smart Logging providers (§78, §81)', () => {
  it('honestly returns CONFIG_REQUIRED from UnconfiguredMealVisionProvider & UnconfiguredSpeechProvider', async () => {
    const vision = new UnconfiguredMealVisionProvider();
    const speech = new UnconfiguredSpeechProvider();

    expect(vision.isConfigured()).toBe(false);
    expect(speech.isConfigured()).toBe(false);

    const visionRes = await vision.analyzeMealPhoto({
      localUri: 'file:///tmp/meal.jpg',
      mimeType: 'image/jpeg',
      byteSize: 42000,
    });
    expect(visionRes.status).toBe('CONFIG_REQUIRED');
    expect(visionRes.items).toEqual([]);
    expect(visionRes.isEstimate).toBe(true);

    const speechRes = await speech.transcribeAudio({
      audioUri: 'file:///tmp/meal.m4a',
      locale: 'fr',
    });
    expect(speechRes.status).toBe('CONFIG_REQUIRED');
    expect(speechRes.transcript).toBe('');
  });

  it('parses FR multi-item meal descriptions deterministically and flags estimates & confidence', async () => {
    const env = await createEnv();
    const parser = new LocalFoodTextParser();
    expect(parser.isConfigured()).toBe(true);

    const res = await parser.parseMealText({
      text: '200g poulet, 150g riz et 1 banane',
      locale: 'fr',
      catalogService: env.nutritionCore.catalog,
      ownerId: env.ownerId,
    });

    expect(res.status).toBe('OK');
    expect(res.isEstimate).toBe(true);
    expect(res.items).toHaveLength(3);

    const chicken = res.items[0]!;
    const rice = res.items[1]!;
    const banana = res.items[2]!;

    expect(chicken.matchedFoodId).toBe('internal:chicken-breast-cooked');
    expect(chicken.quantity).toBe(200);
    expect(chicken.unit).toBe('g');
    expect(chicken.estimatedGrams).toBe(200);
    expect(chicken.nutrients.energy_kcal?.value).toBeCloseTo(330, 1);
    expect(chicken.nutrients.protein?.value).toBeCloseTo(62, 1);
    expect(chicken.isEstimate).toBe(true);
    expect(['HIGH', 'MEDIUM']).toContain(chicken.confidenceLabel);

    expect(rice.matchedFoodId).toBe('internal:white-rice-cooked');
    expect(rice.quantity).toBe(150);
    expect(rice.unit).toBe('g');
    expect(rice.estimatedGrams).toBe(150);
    expect(rice.nutrients.energy_kcal?.value).toBeCloseTo(195, 1);
    expect(rice.isEstimate).toBe(true);

    expect(banana.matchedFoodId).toBe('internal:banana');
    expect(banana.quantity).toBe(1);
    expect(banana.estimatedGrams).toBeCloseTo(118, 1);
    expect(banana.nutrients.energy_kcal?.value).toBeCloseTo(89 * 1.18, 1);
    expect(banana.confidenceLabel).toBe('HIGH');
    expect(banana.isEstimate).toBe(true);
  });

  it('parses EN multi-item meal descriptions ("2 eggs and 80g oats with 200ml milk") and unknown items honestly', async () => {
    const env = await createEnv();
    const parser = new LocalFoodTextParser();

    const res = await parser.parseMealText({
      text: '2 eggs and 80g oats with 200ml milk + 1 mysteryfruit',
      locale: 'en',
      catalogService: env.nutritionCore.catalog,
      ownerId: env.ownerId,
    });

    expect(res.status).toBe('OK');
    expect(res.items).toHaveLength(4);

    const eggs = res.items[0]!;
    const oats = res.items[1]!;
    const milk = res.items[2]!;
    const unknown = res.items[3]!;

    expect(eggs.matchedFoodId).toBe('internal:whole-egg');
    expect(eggs.quantity).toBe(2);
    expect(eggs.estimatedGrams).toBe(100);
    expect(eggs.nutrients.energy_kcal?.value).toBeCloseTo(143, 1);
    expect(eggs.nutrients.protein?.value).toBeCloseTo(12.6, 1);
    expect(eggs.confidenceLabel).toBe('HIGH');

    expect(oats.matchedFoodId).toBe('internal:rolled-oats');
    expect(oats.quantity).toBe(80);
    expect(oats.unit).toBe('g');
    expect(oats.nutrients.energy_kcal?.value).toBeCloseTo(379 * 0.8, 1);
    expect(oats.confidenceLabel).toBe('HIGH');

    expect(milk.matchedFoodId).toBe('internal:whole-milk');
    expect(milk.quantity).toBe(200);
    expect(milk.unit).toBe('ml');
    expect(milk.nutrients.energy_kcal?.value).toBeCloseTo(122, 1);
    expect(milk.confidenceLabel).toBe('HIGH');

    // Unknown food: LOW confidence, never fabricates fake calories/macros
    expect(unknown.matchedFoodId).toBeUndefined();
    expect(unknown.confidenceLabel).toBe('LOW');
    expect(unknown.nutrients).toEqual({});
    expect(unknown.isEstimate).toBe(true);
  });

  it('handles French decimal commas, newlines, and rescales quantities accurately', async () => {
    const env = await createEnv();
    const parser = new LocalFoodTextParser();

    const res = await parser.parseMealText({
      text: '1,5 banane\n100 g avocat',
      locale: 'fr',
      catalogService: env.nutritionCore.catalog,
      ownerId: env.ownerId,
    });

    expect(res.items).toHaveLength(2);
    const first = res.items[0]!;
    const second = res.items[1]!;
    expect(first.quantity).toBe(1.5);
    expect(first.matchedFoodId).toBe('internal:banana');
    expect(second.quantity).toBe(100);
    expect(second.matchedFoodId).toBe('internal:avocado');

    const rescaled = rescaleSmartLogItemQuantity(second, 50);
    expect(rescaled.quantity).toBe(50);
    expect(rescaled.estimatedGrams).toBe(50);
    expect(rescaled.editedByUser).toBe(true);
    expect(rescaled.nutrients.energy_kcal?.value).toBeCloseTo(80, 1);
  });
});

describe('Temp AI Images TTL & Privacy (§179)', () => {
  it('writes temp_ai_images locally without touching sync_queue and purges expired rows respecting keep_explicit', async () => {
    const env = await createEnv();

    const expiringSoon = await registerTempAiImage(env.db, env.ownerId, {
      localUri: 'file:///cache/ai-temp-1.jpg',
      mimeType: 'image/jpeg',
      byteSize: 12000,
      ttlMinutes: 10,
      nowIso: BASE_NOW,
    });
    const keptExplicit = await registerTempAiImage(env.db, env.ownerId, {
      localUri: 'file:///cache/ai-temp-keep.jpg',
      mimeType: 'image/jpeg',
      byteSize: 18000,
      keepExplicit: true,
      ttlMinutes: 5,
      nowIso: BASE_NOW,
    });
    const freshLater = await registerTempAiImage(env.db, env.ownerId, {
      localUri: 'file:///cache/ai-temp-fresh.jpg',
      mimeType: 'image/png',
      byteSize: 22000,
      ttlMinutes: 60,
      nowIso: BASE_NOW,
    });
    // Another owner's expired row must remain untouched
    await registerTempAiImage(env.db, OTHER_OWNER_ID, {
      localUri: 'file:///cache/other-owner.jpg',
      mimeType: 'image/jpeg',
      byteSize: 9000,
      ttlMinutes: 1,
      nowIso: BASE_NOW,
    });

    // Never enqueued in sync_queue
    const queued = await env.db.all<{ entity_type: string }>(
      'SELECT entity_type FROM sync_queue',
    );
    expect(queued).toHaveLength(0);

    const deletedFiles: string[] = [];
    const purgeResult = await purgeExpiredTempAiImages(
      env.db,
      env.ownerId,
      '2026-09-18T12:15:00.000Z',
      (uri) => {
        deletedFiles.push(uri);
      },
    );

    expect(purgeResult.purgedCount).toBe(1);
    expect(purgeResult.purgedIds).toEqual([expiringSoon.id]);
    expect(deletedFiles).toEqual(['file:///cache/ai-temp-1.jpg']);

    const remaining = await listTempAiImages(env.db, env.ownerId);
    expect(remaining.map((r) => r.id).sort()).toEqual(
      [keptExplicit.id, freshLater.id].sort(),
    );

    const otherRemaining = await listTempAiImages(env.db, OTHER_OWNER_ID);
    expect(otherRemaining).toHaveLength(1);
  });

  it('retains DB row for retry if deleteFile cleaner throws during purge', async () => {
    const env = await createEnv();

    const temp = await registerTempAiImage(env.db, env.ownerId, {
      localUri: 'file:///cache/locked.jpg',
      mimeType: 'image/jpeg',
      byteSize: 8000,
      ttlMinutes: 5,
      nowIso: BASE_NOW,
    });

    const firstPurge = await purgeExpiredTempAiImages(
      env.db,
      env.ownerId,
      '2026-09-18T12:10:00.000Z',
      () => {
        throw new Error('FILE_BUSY');
      },
    );

    expect(firstPurge.purgedCount).toBe(0);
    expect(firstPurge.failedUris).toEqual([temp.local_uri]);
    expect(await listTempAiImages(env.db, env.ownerId)).toHaveLength(1);

    const secondPurge = await purgeExpiredTempAiImages(
      env.db,
      env.ownerId,
      '2026-09-18T12:10:00.000Z',
      () => undefined,
    );
    expect(secondPurge.purgedCount).toBe(1);
    expect(await listTempAiImages(env.db, env.ownerId)).toHaveLength(0);
  });
});

describe('Meal Scan flow (§76–§78, §179)', () => {
  const mockVisionProvider: MealVisionProvider = {
    id: 'mock-vision-v1',
    name: 'Mock Vision Provider',
    isConfigured: () => true,
    analyzeMealPhoto: async () => ({
      status: 'OK',
      providerId: 'mock-vision-v1',
      isEstimate: true,
      items: [
        {
          rawLabel: 'Grilled chicken breast (~180g)',
          foodName: 'Chicken breast',
          quantity: 180,
          unit: 'g',
          estimatedGrams: 180,
          confidence: 0.91,
        },
        {
          rawLabel: 'White rice (~150g)',
          foodName: 'White rice',
          quantity: 150,
          unit: 'g',
          estimatedGrams: 150,
          confidence: 0.78,
        },
      ],
    }),
  };

  it('auto-purges temp image after scan by default, returns proposal requiring confirmation, and NEVER auto-logs', async () => {
    const env = await createEnv();
    const deletedUris: string[] = [];

    const proposal = await scanMealPhoto(env.db, env.ownerId, {
      image: {
        localUri: 'file:///cache/plate-scan.jpg',
        mimeType: 'image/jpeg',
        byteSize: 154000,
      },
      diaryDate: DIARY_DATE,
      mealVisionProvider: mockVisionProvider,
      catalogService: env.nutritionCore.catalog,
      deleteFile: (uri) => {
        deletedUris.push(uri);
      },
      nowIso: BASE_NOW,
    });

    expect(proposal.source).toBe('PHOTO_SCAN');
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.isEstimate).toBe(true);
    expect(proposal.providerStatus).toBe('OK');
    expect(proposal.tempImagePurged).toBe(true);
    expect(proposal.tempImageKeptExplicitly).toBe(false);
    expect(deletedUris).toEqual(['file:///cache/plate-scan.jpg']);
    expect(proposal.items).toHaveLength(2);
    const scannedFirst = proposal.items[0]!;
    expect(scannedFirst.matchedFoodId).toBe('internal:chicken-breast-cooked');
    expect(scannedFirst.nutrients.energy_kcal?.value).toBeCloseTo(165 * 1.8, 1);
    expect(proposal.totalNutrients.energy_kcal?.value).toBeCloseTo(
      165 * 1.8 + 130 * 1.5,
      1,
    );

    // Temp image row deleted immediately
    expect(await listTempAiImages(env.db, env.ownerId)).toHaveLength(0);

    // NEVER writes to food_diary_entries or sync_queue during scan
    const entries = await env.repo.list('food_diary_entries');
    expect(entries).toHaveLength(0);
    const queued = await env.db.all('SELECT * FROM sync_queue');
    expect(queued).toHaveLength(0);
  });

  it('preserves temp image as PROCESSED when keepExplicit is true', async () => {
    const env = await createEnv();
    const deleteFile = vi.fn();

    const proposal = await scanMealPhoto(env.db, env.ownerId, {
      image: {
        localUri: 'file:///cache/kept-plate.jpg',
        mimeType: 'image/jpeg',
        byteSize: 98000,
      },
      diaryDate: DIARY_DATE,
      mealVisionProvider: mockVisionProvider,
      catalogService: env.nutritionCore.catalog,
      keepExplicit: true,
      deleteFile,
      nowIso: BASE_NOW,
    });

    expect(proposal.tempImagePurged).toBe(false);
    expect(proposal.tempImageKeptExplicitly).toBe(true);
    expect(deleteFile).not.toHaveBeenCalled();

    const stored = await listTempAiImages(env.db, env.ownerId);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.status).toBe('PROCESSED');
    expect(stored[0]!.keep_explicit).toBe(1);
  });

  it('returns CONFIG_REQUIRED honestly and still purges temp image when vision provider is unconfigured', async () => {
    const env = await createEnv();
    const deletedUris: string[] = [];

    const proposal = await scanMealPhoto(env.db, env.ownerId, {
      image: {
        localUri: 'file:///cache/unconfigured-scan.jpg',
        mimeType: 'image/jpeg',
        byteSize: 64000,
      },
      diaryDate: DIARY_DATE,
      catalogService: env.nutritionCore.catalog,
      deleteFile: (uri) => {
        deletedUris.push(uri);
      },
      nowIso: BASE_NOW,
    });

    expect(proposal.providerStatus).toBe('CONFIG_REQUIRED');
    expect(proposal.isOfflineFallback).toBe(true);
    expect(proposal.items).toEqual([]);
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.tempImagePurged).toBe(true);
    expect(deletedUris).toEqual(['file:///cache/unconfigured-scan.jpg']);
    expect(await listTempAiImages(env.db, env.ownerId)).toHaveLength(0);
  });

  it('rejects unconfirmed or empty meal scan commits and logs immutable snapshots idempotently when confirmed', async () => {
    const env = await createEnv();

    // Add a custom food and make vision return it so we can prove snapshot immutability
    const customFood = await env.nutritionCore.createUserFood({
      name: 'House Bowl',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 250, unit: 'kcal' },
        protein: { value: 20, unit: 'g' },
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
      ],
    });

    const customVision: MealVisionProvider = {
      id: 'mock-vision-custom',
      name: 'Mock Vision',
      isConfigured: () => true,
      analyzeMealPhoto: async () => ({
        status: 'OK',
        providerId: 'mock-vision-custom',
        isEstimate: true,
        items: [
          {
            rawLabel: 'House Bowl 200g',
            foodName: 'House Bowl',
            quantity: 200,
            unit: 'g',
            estimatedGrams: 200,
            confidence: 0.9,
          },
          {
            rawLabel: 'Banana',
            foodName: 'Banana',
            quantity: 1,
            unit: 'piece',
            confidence: 0.85,
          },
        ],
      }),
    };

    const proposal = await scanMealPhoto(env.db, env.ownerId, {
      image: {
        localUri: 'file:///cache/bowl.jpg',
        mimeType: 'image/jpeg',
        byteSize: 55000,
      },
      diaryDate: DIARY_DATE,
      mealVisionProvider: customVision,
      catalogService: env.nutritionCore.catalog,
      nowIso: BASE_NOW,
    });

    // 1. confirmed: false rejected
    await expect(
      confirmMealScanProposal(env.db, env.repo, env.ownerId, {
        proposal,
        diaryDate: DIARY_DATE,
        confirmed: false,
      }),
    ).rejects.toThrowError(new DomainError('SMART_LOG_CONFIRMATION_REQUIRED'));
    expect(await env.repo.list('food_diary_entries')).toHaveLength(0);

    // 2. Empty selection rejected
    await expect(
      confirmMealScanProposal(env.db, env.repo, env.ownerId, {
        proposal,
        editedItems: proposal.items.map((item) => ({
          ...item,
          selected: false,
        })),
        diaryDate: DIARY_DATE,
        confirmed: true,
      }),
    ).rejects.toThrowError(new DomainError('SMART_LOG_EMPTY_SELECTION'));

    // 3. Edit quantity & exclude second item, then confirm with requestId
    const editedFirst = rescaleSmartLogItemQuantity(proposal.items[0]!, 150);
    const editedItems = [
      editedFirst,
      { ...proposal.items[1]!, selected: false },
    ];

    const firstCommit = await confirmMealScanProposal(
      env.db,
      env.repo,
      env.ownerId,
      {
        proposal,
        editedItems,
        diaryDate: DIARY_DATE,
        mealName: 'Lunch',
        confirmed: true,
        requestId: 'scan-req-1',
      },
    );

    expect(firstCommit.deduplicated).toBe(false);
    expect(firstCommit.receiptKey).toBe(
      smartLogReceiptKey(env.ownerId, 'scan-req-1'),
    );
    expect(firstCommit.entries).toHaveLength(1);
    const loggedEntry = firstCommit.entries[0]!;
    expect(loggedEntry.name).toBe('House Bowl');
    expect(loggedEntry.meal).toBe('Lunch');
    expect(loggedEntry.grams).toBe(150);
    expect(loggedEntry.nutrients.energy_kcal?.value).toBeCloseTo(375, 1);
    expect(loggedEntry.foodSnapshot?.calories).toBeCloseTo(375, 1);

    // 4. Idempotent retry with same requestId returns exact same entries, no duplicates
    const retryCommit = await confirmMealScanProposal(
      env.db,
      env.repo,
      env.ownerId,
      {
        proposal,
        editedItems,
        diaryDate: DIARY_DATE,
        mealName: 'Lunch',
        confirmed: true,
        requestId: 'scan-req-1',
      },
    );
    expect(retryCommit.deduplicated).toBe(true);
    expect(retryCommit.entries.map((e) => e.id)).toEqual(
      firstCommit.entries.map((e) => e.id),
    );
    expect(await env.repo.list('food_diary_entries')).toHaveLength(1);

    // 5. Mutating source custom food afterwards MUST NOT mutate the logged historical snapshot
    await env.nutritionCore.updateUserFood(customFood.id, {
      nutrients: {
        energy_kcal: { value: 999, unit: 'kcal' },
        protein: { value: 1, unit: 'g' },
      },
    });
    const reloaded = await env.repo.get('food_diary_entries', loggedEntry.id);
    expect(reloaded.nutrients.energy_kcal?.value).toBeCloseTo(375, 1);
    expect(reloaded.foodSnapshot?.calories).toBeCloseTo(375, 1);
  });
});

describe('Voice & Natural Language Logging flow (§79–§81)', () => {
  it('returns CONFIG_REQUIRED honestly when transcribing audio with unconfigured STT provider', async () => {
    const env = await createEnv();

    const proposal = await transcribeAndParseVoiceMeal({
      audioUri: 'file:///cache/voice.m4a',
      ownerId: env.ownerId,
      locale: 'fr',
      diaryDate: DIARY_DATE,
      catalogService: env.nutritionCore.catalog,
      nowIso: BASE_NOW,
    });

    expect(proposal.source).toBe('VOICE');
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.providerStatus).toBe('CONFIG_REQUIRED');
    expect(proposal.speechStatus).toBe('CONFIG_REQUIRED');
    expect(proposal.items).toEqual([]);
    expect(await env.repo.list('food_diary_entries')).toHaveLength(0);
  });

  it('transcribes audio with configured SpeechProvider, parses FR/EN meal, edits/removes items, and confirms idempotently', async () => {
    const env = await createEnv();

    const mockSpeech: SpeechProvider = {
      id: 'mock-stt-v1',
      name: 'Mock STT',
      isConfigured: () => true,
      transcribeAudio: async () => ({
        status: 'OK',
        providerId: 'mock-stt-v1',
        transcript: '200g poulet, 150g riz et 1 banane',
        confidence: 0.94,
      }),
    };

    const proposal = await transcribeAndParseVoiceMeal({
      audioUri: 'file:///cache/lunch-voice.m4a',
      speechProvider: mockSpeech,
      catalogService: env.nutritionCore.catalog,
      ownerId: env.ownerId,
      locale: 'fr',
      diaryDate: DIARY_DATE,
      nowIso: BASE_NOW,
    });

    expect(proposal.source).toBe('VOICE');
    expect(proposal.rawTranscript).toBe('200g poulet, 150g riz et 1 banane');
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.providerStatus).toBe('OK');
    expect(proposal.speechStatus).toBe('OK');
    expect(proposal.items).toHaveLength(3);

    // NEVER auto-logs
    expect(await env.repo.list('food_diary_entries')).toHaveLength(0);

    // Reject confirmed: false
    await expect(
      confirmVoiceLogProposal(env.db, env.repo, env.ownerId, {
        proposal,
        diaryDate: DIARY_DATE,
        confirmed: false,
      }),
    ).rejects.toThrowError(new DomainError('SMART_LOG_CONFIRMATION_REQUIRED'));

    // Reject empty selection
    await expect(
      confirmVoiceLogProposal(env.db, env.repo, env.ownerId, {
        proposal,
        editedItems: [],
        diaryDate: DIARY_DATE,
        confirmed: true,
      }),
    ).rejects.toThrowError(new DomainError('SMART_LOG_EMPTY_SELECTION'));

    // Edit chicken from 200g -> 250g, remove banana, keep rice
    const editedChicken = rescaleSmartLogItemQuantity(proposal.items[0]!, 250);
    const keptRice = proposal.items[1]!;
    const editedItems = [editedChicken, keptRice];

    const slots = await env.nutritionCore.ensureDefaultMealSlots();
    const lunchSlot = slots.find((s) => s.key === 'LUNCH')!;

    const confirmed = await confirmVoiceLogProposal(
      env.db,
      env.repo,
      env.ownerId,
      {
        proposal,
        editedItems,
        diaryDate: DIARY_DATE,
        mealSlotId: lunchSlot.id,
        confirmed: true,
        requestId: 'voice-req-42',
      },
    );

    expect(confirmed.deduplicated).toBe(false);
    expect(confirmed.entries).toHaveLength(2);
    const firstConfirmed = confirmed.entries[0]!;
    const secondConfirmed = confirmed.entries[1]!;
    expect(firstConfirmed.mealSlotId).toBe(lunchSlot.id);
    expect(firstConfirmed.grams).toBe(250);
    expect(firstConfirmed.nutrients.energy_kcal?.value).toBeCloseTo(
      165 * 2.5,
      1,
    );
    expect(secondConfirmed.grams).toBe(150);

    // Idempotent retry
    const retry = await confirmVoiceLogProposal(env.db, env.repo, env.ownerId, {
      proposal,
      editedItems,
      diaryDate: DIARY_DATE,
      mealSlotId: lunchSlot.id,
      confirmed: true,
      requestId: 'voice-req-42',
    });

    expect(retry.deduplicated).toBe(true);
    expect(retry.entries.map((e) => e.id)).toEqual(
      confirmed.entries.map((e) => e.id),
    );
    expect(await env.repo.list('food_diary_entries')).toHaveLength(2);
  });
});
