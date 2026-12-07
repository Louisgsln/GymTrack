import {
  localFoodTextParser,
  unconfiguredMealVisionProvider,
  unconfiguredSpeechProvider,
  type FoodParsingProvider,
  type MealVisionProvider,
  type SpeechProvider,
} from '../providers/smartLogging';
import type { EntityRepository } from '../repositories/entities';
import type { FoodCatalogService } from './foodCatalog';
import type { ReminderNotificationAdapter } from './loggingReminders';
import {
  confirmMealScanProposal,
  listTempAiImages,
  purgeExpiredTempAiImages,
  registerTempAiImage,
  scanMealPhoto,
  type ConfirmMealScanProposalOptions,
  type RegisterTempAiImageInput,
  type ScanMealPhotoOptions,
  type TempAiImageFileCleaner,
} from './mealScan';
import {
  deleteMedicationLog,
  deleteSideEffect,
  getMedicationPrefs,
  listMedicationLogs,
  listSideEffects,
  logMedicationDose,
  logSideEffect,
  saveMedicationPrefs,
  summarizeMedicationHistory,
  syncMedicationReminders,
  type ListMedicationLogsOptions,
  type ListSideEffectsOptions,
  type LogMedicationDoseInput,
  type LogSideEffectInput,
  type MedicationPrefsPatch,
  type MedicationReminderSyncOptions,
} from './medicationTracking';
import {
  confirmVoiceLogProposal,
  transcribeAndParseVoiceMeal,
  type ConfirmVoiceLogProposalOptions,
  type TranscribeAndParseVoiceMealOptions,
} from './voiceLogging';
import type {
  OptionalMedicationLog,
  OptionalSideEffectLog,
} from '../types/aiSmartHealth';

export interface AiSmartHealthServicesOptions {
  mealVisionProvider?: MealVisionProvider;
  speechProvider?: SpeechProvider;
  foodParser?: FoodParsingProvider;
  tempImageFileCleaner?: TempAiImageFileCleaner;
  medicationReminderAdapter?: ReminderNotificationAdapter;
}

/**
 * Unified owner-bound Wave 6 facade exposing Smart Logging (§76–§81, §179)
 * and Optional Sensitive Health / GLP-1 (§133–§136, §171, §227).
 */
export function createAiSmartHealthServices(
  repo: EntityRepository,
  catalog: FoodCatalogService,
  options: AiSmartHealthServicesOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const mealVisionProvider =
    options.mealVisionProvider ?? unconfiguredMealVisionProvider;
  const speechProvider = options.speechProvider ?? unconfiguredSpeechProvider;
  const foodParser = options.foodParser ?? localFoodTextParser;

  return {
    repo,
    db,
    ownerId,

    smartLogging: {
      mealVisionProvider,
      speechProvider,
      foodParser,

      registerTempImage: (input: RegisterTempAiImageInput) =>
        registerTempAiImage(db, ownerId, {
          nowIso: repo.runtime.now(),
          ...input,
        }),
      listTempImages: () => listTempAiImages(db, ownerId),
      purgeExpiredTempImages: (nowIso?: string) =>
        purgeExpiredTempAiImages(
          db,
          ownerId,
          nowIso ?? repo.runtime.now(),
          options.tempImageFileCleaner,
        ),
      scanMealPhoto: (input: ScanMealPhotoOptions) =>
        scanMealPhoto(db, ownerId, {
          mealVisionProvider,
          catalogService: catalog,
          deleteFile: options.tempImageFileCleaner,
          nowIso: repo.runtime.now(),
          ...input,
        }),
      confirmMealScan: (input: ConfirmMealScanProposalOptions) =>
        confirmMealScanProposal(db, repo, ownerId, input),
      transcribeAndParseVoice: (
        input: Omit<TranscribeAndParseVoiceMealOptions, 'ownerId'>,
      ) =>
        transcribeAndParseVoiceMeal({
          speechProvider,
          parser: foodParser,
          catalogService: catalog,
          nowIso: repo.runtime.now(),
          ...input,
          ownerId,
        }),
      confirmVoiceLog: (input: ConfirmVoiceLogProposalOptions) =>
        confirmVoiceLogProposal(db, repo, ownerId, input),
    },

    medication: {
      getPrefs: () => getMedicationPrefs(db, ownerId),
      savePrefs: (patch: MedicationPrefsPatch) =>
        saveMedicationPrefs(db, ownerId, patch),
      logDose: (input: LogMedicationDoseInput) =>
        logMedicationDose(db, repo, ownerId, input),
      listLogs: (opts?: ListMedicationLogsOptions) =>
        listMedicationLogs(db, repo, ownerId, opts),
      deleteLog: (logId: string) =>
        deleteMedicationLog(db, repo, ownerId, logId),
      logSideEffect: (input: LogSideEffectInput) =>
        logSideEffect(db, repo, ownerId, input),
      listSideEffects: (opts?: ListSideEffectsOptions) =>
        listSideEffects(db, repo, ownerId, opts),
      deleteSideEffect: (logId: string) =>
        deleteSideEffect(db, repo, ownerId, logId),
      syncReminders: (opts?: MedicationReminderSyncOptions) =>
        syncMedicationReminders(
          db,
          ownerId,
          options.medicationReminderAdapter,
          opts,
        ),
      summarizeHistory: (
        logs: readonly OptionalMedicationLog[],
        sideEffects: readonly OptionalSideEffectLog[],
      ) => summarizeMedicationHistory(logs, sideEffects),
    },
  };
}

export type AiSmartHealthServices = ReturnType<
  typeof createAiSmartHealthServices
>;
