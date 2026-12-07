import { z } from 'zod';
import { hhmmTimeSchema } from './healthProgress';
import { nutrientsSchema } from './nutrition';
import { dayOfWeekSchema } from './nutritionAdvanced';

const aiSmartHealthBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

// ---------------------------------------------------------------------------
// Supporting Enums & Shared Contracts (Wave 6: §76–§81, §133–§136, §171, §179, §227)
// ---------------------------------------------------------------------------

export const medicationCategories = ['GLP1', 'OTHER_OPTIONAL'] as const;
export const medicationCategorySchema = z.enum(medicationCategories);
export type MedicationCategory = (typeof medicationCategories)[number];

export const medicationDoseUnits = ['mg', 'mcg', 'ml', 'iu', 'tablet'] as const;
export const medicationDoseUnitSchema = z.enum(medicationDoseUnits);
export type MedicationDoseUnit = (typeof medicationDoseUnits)[number];

export const sideEffectSymptoms = [
  'NAUSEA',
  'FATIGUE',
  'HEADACHE',
  'APPETITE_CHANGE',
  'GI_DISCOMFORT',
  'DIZZINESS',
  'OTHER',
] as const;
export const sideEffectSymptomSchema = z.enum(sideEffectSymptoms);
export type SideEffectSymptom = (typeof sideEffectSymptoms)[number];

export const tempAiImageStatuses = ['PENDING', 'PROCESSED', 'DELETED'] as const;
export const tempAiImageStatusSchema = z.enum(tempAiImageStatuses);
export type TempAiImageStatus = (typeof tempAiImageStatuses)[number];

export const smartLogConfidenceLabels = ['HIGH', 'MEDIUM', 'LOW'] as const;
export const smartLogConfidenceLabelSchema = z.enum(smartLogConfidenceLabels);
export type SmartLogConfidenceLabel = (typeof smartLogConfidenceLabels)[number];

// ---------------------------------------------------------------------------
// 2 Syncable Health Entity Schemas (SQLite v14)
// ---------------------------------------------------------------------------

/** Syncable strictly-private optional medication log (table `optional_medication_logs`, §133–§136, §171). */
export const optionalMedicationLogSchema = z.object({
  ...aiSmartHealthBase,
  medicationName: z.string().trim().min(1).max(160),
  category: medicationCategorySchema,
  doseValue: z.number().finite().positive().max(100000),
  doseUnit: medicationDoseUnitSchema,
  takenAt: z.iso.datetime(),
  diaryDate: z.iso.date(),
  injectionSite: z.string().trim().min(1).max(120).optional(),
  note: z.string().max(2000).optional(),
  visibility: z.literal('PRIVATE'),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type OptionalMedicationLog = z.infer<typeof optionalMedicationLogSchema>;

/** Syncable strictly-private optional side-effect log (table `optional_side_effect_logs`, §135–§136, §171). */
export const optionalSideEffectLogSchema = z.object({
  ...aiSmartHealthBase,
  diaryDate: z.iso.date(),
  loggedAt: z.iso.datetime(),
  symptom: sideEffectSymptomSchema,
  customSymptom: z.string().trim().min(1).max(120).optional(),
  severity: z.number().int().min(1).max(5),
  note: z.string().max(2000).optional(),
  visibility: z.literal('PRIVATE'),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type OptionalSideEffectLog = z.infer<typeof optionalSideEffectLogSchema>;

// ---------------------------------------------------------------------------
// Supporting Domain Types: Temp AI Images, Smart Logging & Medication Prefs
// ---------------------------------------------------------------------------

/** Local-only temporary AI scan image tracking record with TTL expiry (table `temp_ai_images`, §179). */
export const tempAiImageRecordSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  local_uri: z.string().min(1).max(2000),
  mime_type: z.string().min(1).max(80),
  byte_size: z.number().int().positive(),
  keep_explicit: z.union([z.literal(0), z.literal(1)]),
  status: tempAiImageStatusSchema,
  created_at: z.iso.datetime(),
  expires_at: z.iso.datetime(),
  deleted_at: z.iso.datetime().nullable(),
});
export type TempAiImageRecord = z.infer<typeof tempAiImageRecordSchema>;

/** Individual parsed food item awaiting review/confirmation in Smart Logging (§76–§81). */
export const smartLogParsedItemSchema = z.object({
  itemId: z.string().trim().min(1).max(120),
  rawText: z.string().max(500),
  foodName: z.string().trim().min(1).max(200),
  matchedFoodId: z.string().trim().min(1).max(160).optional(),
  matchedFoodProvider: z.string().trim().min(1).max(80).optional(),
  quantity: z.number().finite().positive().max(100000),
  unit: z.string().trim().min(1).max(40),
  estimatedGrams: z.number().finite().positive().max(100000).optional(),
  confidence: z.number().finite().min(0).max(1),
  confidenceLabel: smartLogConfidenceLabelSchema,
  nutrients: nutrientsSchema,
  selected: z.boolean(),
  editedByUser: z.boolean().optional(),
});
export type SmartLogParsedItem = z.infer<typeof smartLogParsedItemSchema>;

/** Meal photo scan proposal always requiring explicit confirmation before diary commit (§76–§78, §81). */
export const mealScanProposalSchema = z.object({
  proposalId: z.string().trim().min(1).max(120),
  source: z.literal('PHOTO_SCAN'),
  tempImageId: z.uuid().optional(),
  diaryDate: z.iso.date(),
  mealSlotId: z.uuid().nullable().optional(),
  items: z.array(smartLogParsedItemSchema).max(50),
  totalNutrients: nutrientsSchema,
  requiresConfirmation: z.literal(true),
  isOfflineFallback: z.boolean(),
  providerId: z.string().trim().min(1).max(80),
  createdAt: z.iso.datetime(),
  note: z.string().max(1000).optional(),
});
export type MealScanProposal = z.infer<typeof mealScanProposalSchema>;

/** Voice or natural-language food log proposal always requiring explicit confirmation (§79–§81). */
export const voiceLogProposalSchema = z.object({
  proposalId: z.string().trim().min(1).max(120),
  source: z.enum(['VOICE', 'TEXT']),
  rawTranscript: z.string().max(4000),
  diaryDate: z.iso.date(),
  mealSlotId: z.uuid().nullable().optional(),
  items: z.array(smartLogParsedItemSchema).max(50),
  totalNutrients: nutrientsSchema,
  requiresConfirmation: z.literal(true),
  isOfflineFallback: z.boolean(),
  providerId: z.string().trim().min(1).max(80),
  createdAt: z.iso.datetime(),
});
export type VoiceLogProposal = z.infer<typeof voiceLogProposalSchema>;

/** Local optional medication preferences (`local_settings`: `medication-prefs:<ownerId>`, §133–§134). */
export const medicationPrefsSchema = z.object({
  enabled: z.boolean(),
  nonMedicalAcknowledged: z.boolean(),
  medicationLabel: z.string().trim().min(1).max(160).optional(),
  reminderDaysOfWeek: z.array(dayOfWeekSchema).max(7).optional(),
  reminderTime: hhmmTimeSchema.optional(),
});
export type MedicationPrefs = z.infer<typeof medicationPrefsSchema>;
