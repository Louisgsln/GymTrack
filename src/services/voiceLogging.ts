import { z } from 'zod';
import type { Database } from '../database/connection';
import {
  localDiaryDate,
  nutrientTotals,
} from '../features/nutrition/calculations';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import {
  localFoodTextParser,
  unconfiguredSpeechProvider,
  type FoodParsingProvider,
  type SmartLoggingProviderStatus,
  type SmartLogReviewItem,
  type SpeechProvider,
} from '../providers/smartLogging';
import type { EntityRepository } from '../repositories/entities';
import {
  voiceLogProposalSchema,
  type SmartLogParsedItem,
  type VoiceLogProposal,
} from '../types/aiSmartHealth';
import { DomainError } from '../utils/errors';
import type { FoodCatalogService } from './foodCatalog';
import {
  commitSmartLogProposalItems,
  type ConfirmSmartLogResult,
} from './mealScan';

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();

export interface VoiceLogProposalResult extends VoiceLogProposal {
  items: SmartLogReviewItem[];
  isEstimate: boolean;
  providerStatus: SmartLoggingProviderStatus;
  speechStatus?: SmartLoggingProviderStatus;
  parserStatus: SmartLoggingProviderStatus;
  providerMessage?: string;
}

export interface TranscribeAndParseVoiceMealOptions {
  audioUri?: string;
  manualTranscript?: string;
  speechProvider?: SpeechProvider;
  parser?: FoodParsingProvider;
  catalogService?: FoodCatalogService;
  ownerId: string;
  locale?: 'fr' | 'en';
  diaryDate?: string;
  mealSlotId?: string | null;
  nowIso?: string;
  proposalId?: string;
}

export interface ConfirmVoiceLogProposalOptions {
  proposal: VoiceLogProposal;
  editedItems?: readonly SmartLogParsedItem[];
  diaryDate?: string;
  mealSlotId?: string | null;
  mealName?: string;
  confirmed: boolean;
  requestId?: string;
}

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

/**
 * Transcribe optional voice audio (via `speechProvider`) and/or parse a natural-language
 * meal transcript (via `parser`) into an editable `VoiceLogProposalResult`.
 *
 * - Always returns `requiresConfirmation: true` and NEVER writes to `food_diary_entries` (§79–§80).
 * - Reports honest `CONFIG_REQUIRED` / `OFFLINE` / `UNAVAILABLE` provider status when STT is unconfigured.
 */
export async function transcribeAndParseVoiceMeal(
  options: TranscribeAndParseVoiceMealOptions,
): Promise<VoiceLogProposalResult> {
  const validOwnerId = uuidSchema.parse(options.ownerId);
  const locale = options.locale ?? 'fr';
  const nowIso = options.nowIso
    ? isoDatetimeSchema.parse(options.nowIso)
    : new Date().toISOString();
  const diaryDate = assertValidDiaryDate(
    options.diaryDate ?? localDiaryDate(new Date(nowIso)),
  );
  const speechProvider = options.speechProvider ?? unconfiguredSpeechProvider;
  const parser = options.parser ?? localFoodTextParser;
  const proposalId = options.proposalId ?? `voice-log-${generateUuid()}`;

  const manualText = options.manualTranscript?.trim() ?? '';
  let source: 'VOICE' | 'TEXT' = 'TEXT';
  let rawTranscript = manualText;
  let speechStatus: SmartLoggingProviderStatus | undefined;
  let providerMessage: string | undefined;

  if (!manualText && options.audioUri) {
    source = 'VOICE';
    const speechRes = await speechProvider.transcribeAudio({
      audioUri: options.audioUri,
      locale,
    });
    speechStatus = speechRes.status;
    providerMessage = speechRes.message;

    if (speechRes.status !== 'OK') {
      const base = voiceLogProposalSchema.parse({
        proposalId,
        source,
        rawTranscript: '',
        diaryDate,
        mealSlotId: options.mealSlotId ?? null,
        items: [],
        totalNutrients: {},
        requiresConfirmation: true,
        isOfflineFallback: true,
        providerId: speechRes.providerId,
        createdAt: nowIso,
      });

      return {
        ...base,
        items: [],
        isEstimate: true,
        providerStatus: speechRes.status,
        speechStatus: speechRes.status,
        parserStatus: parser.isConfigured() ? 'OK' : 'CONFIG_REQUIRED',
        ...(providerMessage ? { providerMessage } : {}),
      };
    }

    rawTranscript = speechRes.transcript.trim();
  }

  if (!rawTranscript) {
    const base = voiceLogProposalSchema.parse({
      proposalId,
      source,
      rawTranscript: '',
      diaryDate,
      mealSlotId: options.mealSlotId ?? null,
      items: [],
      totalNutrients: {},
      requiresConfirmation: true,
      isOfflineFallback: false,
      providerId: parser.id,
      createdAt: nowIso,
    });

    return {
      ...base,
      items: [],
      isEstimate: true,
      providerStatus: 'OK',
      ...(speechStatus ? { speechStatus } : {}),
      parserStatus: 'OK',
      ...(providerMessage ? { providerMessage } : {}),
    };
  }

  const parsedRes = await parser.parseMealText({
    text: rawTranscript,
    locale,
    catalogService: options.catalogService,
    ownerId: validOwnerId,
  });

  const reviewItems = parsedRes.status === 'OK' ? parsedRes.items : [];
  const totalNutrients = nutrientTotals(
    reviewItems.filter((item) => item.selected).map((item) => item.nutrients),
  );
  const providerId =
    source === 'VOICE'
      ? `${speechProvider.id}+${parsedRes.providerId}`.slice(0, 80)
      : parsedRes.providerId.slice(0, 80);

  const base = voiceLogProposalSchema.parse({
    proposalId,
    source,
    rawTranscript: rawTranscript.slice(0, 4000),
    diaryDate,
    mealSlotId: options.mealSlotId ?? null,
    items: reviewItems,
    totalNutrients,
    requiresConfirmation: true,
    isOfflineFallback: parsedRes.status !== 'OK',
    providerId,
    createdAt: nowIso,
  });

  return {
    ...base,
    items: reviewItems,
    isEstimate: parsedRes.isEstimate,
    providerStatus: parsedRes.status,
    ...(speechStatus ? { speechStatus } : {}),
    parserStatus: parsedRes.status,
    ...((parsedRes.message ?? providerMessage)
      ? { providerMessage: parsedRes.message ?? providerMessage }
      : {}),
  };
}

/**
 * Confirm and log a reviewed `VoiceLogProposal` into `food_diary_entries` (§79–§80).
 * Enforces explicit `confirmed === true`, non-empty selection, atomic immutable snapshots,
 * and idempotent `smart-log:<ownerId>:<requestId>` receipts.
 */
export async function confirmVoiceLogProposal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ConfirmVoiceLogProposalOptions,
): Promise<ConfirmSmartLogResult> {
  if (options.confirmed !== true) {
    throw new DomainError('SMART_LOG_CONFIRMATION_REQUIRED');
  }
  const validatedProposal = voiceLogProposalSchema.parse(options.proposal);
  const items = options.editedItems ?? validatedProposal.items;

  return commitSmartLogProposalItems(db, repo, ownerId, {
    proposalId: validatedProposal.proposalId,
    source: validatedProposal.source,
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
