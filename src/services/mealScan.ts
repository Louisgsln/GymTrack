import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  localDiaryDate,
  nutrientTotals,
} from '../features/nutrition/calculations';
import {
  assertValidDiaryDate,
  buildFoodSnapshot,
  cloneNutrients,
} from '../features/nutrition/diaryOperations';
import {
  clampConfidence,
  confidenceToLabel,
  matchFoodInCatalog,
  scaleFoodForQuantity,
  unconfiguredMealVisionProvider,
  type MealVisionProvider,
  type SmartLoggingProviderStatus,
  type SmartLogReviewItem,
} from '../providers/smartLogging';
import type { EntityRepository } from '../repositories/entities';
import {
  mealScanProposalSchema,
  smartLogParsedItemSchema,
  tempAiImageRecordSchema,
  type MealScanProposal,
  type SmartLogParsedItem,
  type TempAiImageRecord,
} from '../types/aiSmartHealth';
import {
  foodProviderIdSchema,
  type DiaryEntry,
  type FoodProviderId,
  type MealSlot,
  type Nutrients,
} from '../types/nutrition';
import { DomainError } from '../utils/errors';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import type { FoodCatalogService } from './foodCatalog';

/** Default TTL (minutes) for temporary AI meal scan images before automatic purge (§179). */
export const DEFAULT_TEMP_AI_IMAGE_TTL_MINUTES = 15;
const MAX_TEMP_AI_IMAGE_TTL_MINUTES = 24 * 60;

/** Injectable callback used to delete local temporary AI image files from device storage (§179). */
export type TempAiImageFileCleaner = (localUri: string) => Promise<void> | void;

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();
const requestIdSchema = z.string().trim().min(1).max(160);
const mealNameSchema = z.string().trim().min(1).max(100);

const registerTempAiImageInputSchema = z.object({
  localUri: z.string().trim().min(1).max(2000),
  mimeType: z.string().trim().min(1).max(80),
  byteSize: z.number().int().positive(),
  keepExplicit: z.boolean().optional(),
  ttlMinutes: z
    .number()
    .finite()
    .positive()
    .max(MAX_TEMP_AI_IMAGE_TTL_MINUTES)
    .optional(),
  nowIso: isoDatetimeSchema.optional(),
  id: uuidSchema.optional(),
});

export type RegisterTempAiImageInput = z.input<
  typeof registerTempAiImageInputSchema
>;

export interface PurgeTempAiImagesResult {
  purgedCount: number;
  purgedIds: string[];
  deletedUris: string[];
  failedUris: string[];
}

export interface MealScanProposalResult extends MealScanProposal {
  items: SmartLogReviewItem[];
  isEstimate: true;
  providerStatus: SmartLoggingProviderStatus;
  providerMessage?: string;
  tempImagePurged: boolean;
  tempImageKeptExplicitly: boolean;
}

export interface ScanMealPhotoOptions {
  image: {
    localUri: string;
    mimeType: string;
    byteSize: number;
  };
  diaryDate?: string;
  mealSlotId?: string | null;
  locale?: 'fr' | 'en';
  mealVisionProvider?: MealVisionProvider;
  catalogService?: FoodCatalogService;
  keepExplicit?: boolean;
  ttlMinutes?: number;
  deleteFile?: TempAiImageFileCleaner;
  nowIso?: string;
  proposalId?: string;
}

export interface ConfirmMealScanProposalOptions {
  proposal: MealScanProposal;
  editedItems?: readonly SmartLogParsedItem[];
  diaryDate?: string;
  mealSlotId?: string | null;
  mealName?: string;
  confirmed: boolean;
  requestId?: string;
}

export interface ConfirmSmartLogResult {
  entries: DiaryEntry[];
  totalNutrients: Nutrients;
  deduplicated: boolean;
  receiptKey: string | null;
}

const smartLogReceiptSchema = z.object({
  kind: z.literal('smart_log'),
  source: z.enum(['PHOTO_SCAN', 'VOICE', 'TEXT']),
  proposalId: z.string().min(1),
  entryIds: z.array(z.uuid()),
});

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Build the deterministic local idempotency receipt key for Smart Logging confirmations. */
export function smartLogReceiptKey(ownerId: string, requestId: string): string {
  const validOwner = uuidSchema.parse(ownerId);
  const validRequest = requestIdSchema.parse(requestId);
  return `smart-log:${validOwner}:${validRequest}`;
}

async function readLocalSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertLocalSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

async function resolveActiveMealSlot(
  repo: EntityRepository,
  slotId: string | null | undefined,
  tx: SqlConnection,
): Promise<MealSlot | null> {
  if (!slotId) return null;
  try {
    const slot = await repo.get('meal_slots', slotId, tx);
    if (slot.deletedAt) throw new DomainError('MEAL_SLOT_NOT_FOUND');
    return slot;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_SLOT_NOT_FOUND');
    }
    throw error;
  }
}

function resolveFoodProvider(
  rawProvider: string | undefined,
): FoodProviderId | null {
  if (!rawProvider) return null;
  const parsed = foodProviderIdSchema.safeParse(rawProvider);
  return parsed.success ? parsed.data : null;
}

/**
 * Register a local-only temporary AI scan image in `temp_ai_images` with TTL expiry (§179).
 * NEVER writes to `sync_queue` — temporary AI images never leave the local device via sync.
 */
export async function registerTempAiImage(
  db: Database,
  ownerId: string,
  input: RegisterTempAiImageInput,
): Promise<TempAiImageRecord> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const parsed = registerTempAiImageInputSchema.parse(input);
  const ttlMinutes = parsed.ttlMinutes ?? DEFAULT_TEMP_AI_IMAGE_TTL_MINUTES;
  const createdAt = parsed.nowIso ?? new Date().toISOString();
  const expiresAt = new Date(
    Date.parse(createdAt) + ttlMinutes * 60_000,
  ).toISOString();
  const keepExplicit: 0 | 1 = parsed.keepExplicit ? 1 : 0;
  const id = parsed.id ?? generateUuid();

  const record = tempAiImageRecordSchema.parse({
    id,
    owner_id: validOwnerId,
    local_uri: parsed.localUri,
    mime_type: parsed.mimeType,
    byte_size: parsed.byteSize,
    keep_explicit: keepExplicit,
    status: 'PENDING',
    created_at: createdAt,
    expires_at: expiresAt,
    deleted_at: null,
  });

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO temp_ai_images(
        id, owner_id, local_uri, mime_type, byte_size,
        keep_explicit, status, created_at, expires_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.owner_id,
        record.local_uri,
        record.mime_type,
        record.byte_size,
        record.keep_explicit,
        record.status,
        record.created_at,
        record.expires_at,
        record.deleted_at,
      ],
    );
  });

  return record;
}

/** List local temporary AI image records for `ownerId`. */
export async function listTempAiImages(
  db: Database,
  ownerId: string,
): Promise<TempAiImageRecord[]> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const rows = await db.all<TempAiImageRecord>(
    'SELECT id, owner_id, local_uri, mime_type, byte_size, keep_explicit, status, created_at, expires_at, deleted_at FROM temp_ai_images WHERE owner_id = ? ORDER BY created_at ASC, id ASC',
    [validOwnerId],
  );
  return rows.map((row) => tempAiImageRecordSchema.parse(row));
}

/**
 * Delete expired or processed rows in `temp_ai_images` where `keep_explicit = 0` (§179).
 * Invokes the injectable `deleteFile` cleaner for each purged URI before removing the row.
 */
export async function purgeExpiredTempAiImages(
  db: Database,
  ownerId: string,
  nowIso: string,
  deleteFile?: TempAiImageFileCleaner,
): Promise<PurgeTempAiImagesResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const validNow = isoDatetimeSchema.parse(nowIso);

  const candidates = await db.all<TempAiImageRecord>(
    `SELECT id, owner_id, local_uri, mime_type, byte_size, keep_explicit, status, created_at, expires_at, deleted_at
     FROM temp_ai_images
     WHERE owner_id = ?
       AND keep_explicit = 0
       AND (status = 'PROCESSED' OR status = 'DELETED' OR expires_at <= ?)`,
    [validOwnerId, validNow],
  );

  const purgedIds: string[] = [];
  const deletedUris: string[] = [];
  const failedUris: string[] = [];

  for (const row of candidates) {
    if (deleteFile) {
      try {
        await deleteFile(row.local_uri);
      } catch {
        failedUris.push(row.local_uri);
        continue;
      }
    }
    purgedIds.push(row.id);
    deletedUris.push(row.local_uri);
  }

  if (purgedIds.length > 0) {
    await db.transaction(async (tx) => {
      for (const id of purgedIds) {
        await tx.run(
          'DELETE FROM temp_ai_images WHERE id = ? AND owner_id = ? AND keep_explicit = 0',
          [id, validOwnerId],
        );
      }
    });
  }

  return {
    purgedCount: purgedIds.length,
    purgedIds,
    deletedUris,
    failedUris,
  };
}

/**
 * Scan a meal photo through `mealVisionProvider`, match detected foods against `FoodCatalogService`,
 * and return an editable `MealScanProposalResult` (`requiresConfirmation: true`, `isEstimate: true`).
 *
 * - Auto-purges the temporary image immediately after processing unless `keepExplicit === true` (§179).
 * - NEVER writes to `food_diary_entries` or `sync_queue` (§76–§77).
 */
export async function scanMealPhoto(
  db: Database,
  ownerId: string,
  options: ScanMealPhotoOptions,
): Promise<MealScanProposalResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const nowIso = options.nowIso
    ? isoDatetimeSchema.parse(options.nowIso)
    : new Date().toISOString();
  const diaryDate = assertValidDiaryDate(
    options.diaryDate ?? localDiaryDate(new Date(nowIso)),
  );
  const keepExplicit = options.keepExplicit === true;
  const provider = options.mealVisionProvider ?? unconfiguredMealVisionProvider;

  const tempRecord = await registerTempAiImage(db, validOwnerId, {
    localUri: options.image.localUri,
    mimeType: options.image.mimeType,
    byteSize: options.image.byteSize,
    keepExplicit,
    ttlMinutes: options.ttlMinutes,
    nowIso,
  });

  let tempImagePurged = false;

  try {
    const visionResult = await provider.analyzeMealPhoto({
      localUri: tempRecord.local_uri,
      mimeType: tempRecord.mime_type,
      byteSize: tempRecord.byte_size,
      locale: options.locale,
    });

    const reviewItems: SmartLogReviewItem[] = [];

    if (visionResult.status === 'OK') {
      for (let i = 0; i < visionResult.items.length; i += 1) {
        const detected = visionResult.items[i];
        if (!detected) continue;
        const match = await matchFoodInCatalog(
          detected.foodName,
          options.catalogService,
        );

        let nutrients: Nutrients;
        let estimatedGrams = detected.estimatedGrams;
        let resolvedUnit = detected.unit.trim() || 'serving';
        let foodName = detected.foodName.trim();

        if (match.food) {
          foodName = match.food.name;
          const scaled = scaleFoodForQuantity(
            match.food,
            detected.quantity,
            detected.unit,
            detected.estimatedGrams,
          );
          nutrients = scaled.nutrients;
          estimatedGrams = scaled.estimatedGrams ?? estimatedGrams;
          resolvedUnit = scaled.resolvedUnit;
        } else {
          nutrients = detected.estimatedNutrients
            ? cloneNutrients(detected.estimatedNutrients)
            : {};
        }

        const confidence = clampConfidence(detected.confidence);
        const confidenceLabel =
          detected.confidenceLabel ?? confidenceToLabel(confidence);

        const validated = smartLogParsedItemSchema.parse({
          itemId: `scan-${i + 1}`,
          rawText: detected.rawLabel.slice(0, 500),
          foodName: foodName.slice(0, 200),
          ...(match.food
            ? {
                matchedFoodId: match.food.id,
                matchedFoodProvider: match.food.provider,
              }
            : {}),
          quantity: detected.quantity,
          unit: resolvedUnit.slice(0, 40),
          ...(estimatedGrams !== undefined ? { estimatedGrams } : {}),
          confidence,
          confidenceLabel,
          nutrients,
          selected: true,
          editedByUser: false,
        });

        reviewItems.push({
          ...validated,
          isEstimate: true,
        });
      }
    }

    // Mark temp image PROCESSED and immediately purge if user did NOT explicitly opt in (§179).
    await db.transaction(async (tx) => {
      await tx.run(
        "UPDATE temp_ai_images SET status = 'PROCESSED' WHERE id = ? AND owner_id = ?",
        [tempRecord.id, validOwnerId],
      );
    });

    if (!keepExplicit) {
      const purgeRes = await purgeExpiredTempAiImages(
        db,
        validOwnerId,
        nowIso,
        options.deleteFile,
      );
      tempImagePurged = purgeRes.purgedIds.includes(tempRecord.id);
    }

    const totalNutrients = nutrientTotals(
      reviewItems.filter((item) => item.selected).map((item) => item.nutrients),
    );

    const baseProposal = mealScanProposalSchema.parse({
      proposalId: options.proposalId ?? `meal-scan-${generateUuid()}`,
      source: 'PHOTO_SCAN',
      tempImageId: tempRecord.id,
      diaryDate,
      mealSlotId: options.mealSlotId ?? null,
      items: reviewItems,
      totalNutrients,
      requiresConfirmation: true,
      isOfflineFallback: visionResult.status !== 'OK',
      providerId: visionResult.providerId,
      createdAt: nowIso,
      ...(visionResult.message
        ? { note: visionResult.message.slice(0, 1000) }
        : {}),
    });

    return {
      ...baseProposal,
      items: reviewItems,
      isEstimate: true,
      providerStatus: visionResult.status,
      ...(visionResult.message
        ? { providerMessage: visionResult.message }
        : {}),
      tempImagePurged,
      tempImageKeptExplicitly: keepExplicit,
    };
  } catch (error) {
    // Even if the provider throws, never leave an unpurged temp image when keepExplicit is false.
    await db.transaction(async (tx) => {
      await tx.run(
        "UPDATE temp_ai_images SET status = 'PROCESSED' WHERE id = ? AND owner_id = ?",
        [tempRecord.id, validOwnerId],
      );
    });
    if (!keepExplicit) {
      await purgeExpiredTempAiImages(
        db,
        validOwnerId,
        nowIso,
        options.deleteFile,
      );
    }
    throw error;
  }
}

/**
 * Shared atomic confirmation engine for Smart Logging proposals (Meal Scan & Voice Log).
 * Enforces explicit `confirmed === true`, non-empty selection, immutable food snapshots,
 * and idempotent `smart-log:<ownerId>:<requestId>` receipts.
 */
export async function commitSmartLogProposalItems(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  params: {
    proposalId: string;
    source: 'PHOTO_SCAN' | 'VOICE' | 'TEXT';
    requiresConfirmation: true;
    items: readonly SmartLogParsedItem[];
    diaryDate: string;
    mealSlotId?: string | null;
    mealName?: string;
    confirmed: boolean;
    requestId?: string;
  },
): Promise<ConfirmSmartLogResult> {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
  if (params.confirmed !== true || params.requiresConfirmation !== true) {
    throw new DomainError('SMART_LOG_CONFIRMATION_REQUIRED');
  }

  const diaryDate = assertValidDiaryDate(params.diaryDate);
  const parsedItems = params.items.map((item) =>
    smartLogParsedItemSchema.parse(item),
  );
  const selectedItems = parsedItems.filter((item) => item.selected);

  if (selectedItems.length === 0) {
    throw new DomainError('SMART_LOG_EMPTY_SELECTION');
  }

  const receiptKey = params.requestId
    ? smartLogReceiptKey(ownerId, params.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existingRaw = await readLocalSetting(tx, receiptKey);
      if (existingRaw) {
        const receipt = smartLogReceiptSchema.parse(JSON.parse(existingRaw));
        const existingEntries: DiaryEntry[] = [];
        for (const entryId of receipt.entryIds) {
          existingEntries.push(
            await repo.get('food_diary_entries', entryId, tx),
          );
        }
        return {
          entries: existingEntries,
          totalNutrients: nutrientTotals(
            existingEntries.map((entry) => entry.nutrients),
          ),
          deduplicated: true,
          receiptKey,
        };
      }
    }

    const slot = await resolveActiveMealSlot(repo, params.mealSlotId, tx);
    const mealLabel =
      params.mealName !== undefined && params.mealName.trim().length > 0
        ? mealNameSchema.parse(params.mealName)
        : slot
          ? slot.label
          : 'Meal';

    const savedEntries: DiaryEntry[] = [];

    for (const item of selectedItems) {
      const base = repo.base();
      const clonedNutrients = cloneNutrients(item.nutrients);
      const entryName = item.foodName.trim().slice(0, 160);
      const snapshot = buildFoodSnapshot(entryName, clonedNutrients, null);
      const provider = resolveFoodProvider(item.matchedFoodProvider);
      const entrySource: DiaryEntry['source'] =
        item.matchedFoodId && provider === 'CUSTOM'
          ? 'CUSTOM'
          : item.matchedFoodId
            ? 'PROVIDER'
            : 'QUICK_ADD';
      const grams =
        item.estimatedGrams !== undefined
          ? item.estimatedGrams
          : item.unit === 'g'
            ? item.quantity
            : null;
      const servingDescription = `${item.quantity} ${item.unit}`.slice(0, 120);

      const saved = await repo.save(
        'food_diary_entries',
        {
          ...base,
          diaryDate,
          meal: mealLabel,
          name: entryName,
          grams,
          source: entrySource,
          foodId: item.matchedFoodId ?? null,
          nutrients: clonedNutrients,
          loggedAt: base.createdAt,
          deletedAt: null,
          mealSlotId: slot ? slot.id : null,
          servingId: null,
          servings: item.quantity,
          servingDescription,
          note: null,
          foodProvider: provider,
          foodExternalId: item.matchedFoodId ?? null,
          foodQualityLabel: provider === 'INTERNAL' ? 'VERIFIED' : null,
          foodBarcode: null,
          foodBrand: null,
          foodSnapshot: snapshot,
        },
        tx,
      );
      savedEntries.push(saved);
    }

    if (receiptKey) {
      await upsertLocalSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'smart_log',
          source: params.source,
          proposalId: params.proposalId,
          entryIds: savedEntries.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, diaryDate);
    return {
      entries: savedEntries,
      totalNutrients: nutrientTotals(
        savedEntries.map((entry) => entry.nutrients),
      ),
      deduplicated: false,
      receiptKey,
    };
  });
}

/**
 * Confirm and log a reviewed `MealScanProposal` into `food_diary_entries` (§76–§77).
 * Rejects `confirmed !== true` (`SMART_LOG_CONFIRMATION_REQUIRED`) and empty selections (`SMART_LOG_EMPTY_SELECTION`).
 */
export async function confirmMealScanProposal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ConfirmMealScanProposalOptions,
): Promise<ConfirmSmartLogResult> {
  if (options.confirmed !== true) {
    throw new DomainError('SMART_LOG_CONFIRMATION_REQUIRED');
  }
  const validatedProposal = mealScanProposalSchema.parse(options.proposal);
  const items = options.editedItems ?? validatedProposal.items;

  return commitSmartLogProposalItems(db, repo, ownerId, {
    proposalId: validatedProposal.proposalId,
    source: 'PHOTO_SCAN',
    requiresConfirmation: validatedProposal.requiresConfirmation,
    items,
    diaryDate: options.diaryDate ?? validatedProposal.diaryDate,
    mealSlotId:
      options.mealSlotId !== undefined
        ? options.mealSlotId
        : validatedProposal.mealSlotId,
    mealName: options.mealName,
    confirmed: options.confirmed,
    requestId: options.requestId,
  });
}
