import {
  accountVisibilitySchema,
  activityLevelValues,
  bodyMeasurementUnitValues,
  distanceUnitValues,
  fitnessGoalValues,
  liftingExperienceValues,
  profileBiologicalSexValues,
  profileLocaleValues,
  trainingInterestSchema,
  usernameSchema,
  weightUnitValues,
  type AccountVisibility,
  type ActivityLevel,
  type FitnessGoal,
  type LiftingExperience,
  type ProfileBiologicalSex,
  type TrainingInterest,
  type UserProfile,
} from '../../types/authSync';
import type { EnergyGoalType } from '../../types/nutritionAdvanced';
import { DomainError } from '../../utils/errors';
import { calculateEnergyGoal, type EnergyGoalResult } from '../nutrition/goals';
import { equipment, taxonomyEntry } from '../training/taxonomy';

export const ONBOARDING_STEP_COUNT = 6;

export type OnboardingStepIndex = 0 | 1 | 2 | 3 | 4 | 5;

export type OnboardingStepId =
  | 'IDENTITY'
  | 'BODY_METRICS'
  | 'GOALS_ACTIVITY'
  | 'TRAINING_PROFILE'
  | 'DIETARY_ALLERGENS'
  | 'REVIEW';

export interface WizardDraftState {
  trainingInterest: TrainingInterest;
  displayName: string;
  username: string;
  locale: 'fr' | 'en';
  weightUnit: (typeof weightUnitValues)[number];
  distanceUnit: (typeof distanceUnitValues)[number];
  measurementUnit: (typeof bodyMeasurementUnitValues)[number];
  birthDate: string;
  biologicalSex?: ProfileBiologicalSex;
  heightCmText: string;
  weightKgText: string;
  targetWeightKgText: string;
  fitnessGoal?: FitnessGoal;
  activityLevel?: ActivityLevel;
  liftingExperience?: LiftingExperience;
  weeklySessionsText: string;
  availableEquipment: string[];
  dietaryPreferences: string[];
  allergens: string[];
}

/** Keep intermediate decimal input (for example "78,") editable. */
export function localizedMeasurement(
  value: string,
  locale: WizardDraftState['locale'],
): string {
  return locale === 'fr' ? value.replace('.', ',') : value.replace(',', '.');
}

export interface OnboardingProfilePatch {
  trainingInterest?: TrainingInterest | null;
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  accountVisibility?: AccountVisibility | null;
  locale?: (typeof profileLocaleValues)[number] | null;
  weightUnit?: (typeof weightUnitValues)[number] | null;
  distanceUnit?: (typeof distanceUnitValues)[number] | null;
  measurementUnit?: (typeof bodyMeasurementUnitValues)[number] | null;
  birthDate?: string | null;
  biologicalSex?: ProfileBiologicalSex | null;
  heightCm?: number | null;
  weightKg?: number | null;
  targetWeightKg?: number | null;
  fitnessGoal?: FitnessGoal | null;
  activityLevel?: ActivityLevel | null;
  liftingExperience?: LiftingExperience | null;
  weeklySessions?: number | null;
  availableEquipment?: string[] | null;
  dietaryPreferences?: string[] | null;
  allergens?: string[] | null;
}

export type OnboardingProfileField = keyof OnboardingProfilePatch;

export interface OnboardingStepDefinition {
  index: OnboardingStepIndex;
  id: OnboardingStepId;
  fields: readonly OnboardingProfileField[];
}

export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
  {
    index: 0,
    id: 'IDENTITY',
    fields: [
      'trainingInterest',
      'displayName',
      'username',
      'avatarUrl',
      'locale',
      'weightUnit',
      'distanceUnit',
      'measurementUnit',
    ],
  },
  {
    index: 1,
    id: 'BODY_METRICS',
    fields: [
      'birthDate',
      'biologicalSex',
      'heightCm',
      'weightKg',
      'targetWeightKg',
    ],
  },
  {
    index: 2,
    id: 'GOALS_ACTIVITY',
    fields: ['fitnessGoal', 'activityLevel'],
  },
  {
    index: 3,
    id: 'TRAINING_PROFILE',
    fields: ['liftingExperience', 'weeklySessions', 'availableEquipment'],
  },
  {
    index: 4,
    id: 'DIETARY_ALLERGENS',
    fields: ['dietaryPreferences', 'allergens'],
  },
  {
    index: 5,
    id: 'REVIEW',
    fields: [],
  },
] as const;

export const CANONICAL_EQUIPMENT_KEYS: readonly string[] = equipment.map(
  (entry) => entry.id,
);

const CANONICAL_EQUIPMENT_KEY_SET = new Set<string>(CANONICAL_EQUIPMENT_KEYS);

export const DIETARY_PREFERENCE_PRESETS = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'halal',
  'kosher',
  'high_protein',
  'gluten_free',
  'dairy_free',
] as const;
export type DietaryPreferencePreset =
  (typeof DIETARY_PREFERENCE_PRESETS)[number];

export const ALLERGEN_PRESETS = [
  'peanuts',
  'tree_nuts',
  'milk',
  'eggs',
  'soy',
  'wheat',
  'fish',
  'shellfish',
  'sesame',
] as const;
export type AllergenPreset = (typeof ALLERGEN_PRESETS)[number];

export const ACTIVITY_LEVEL_FACTORS: Readonly<Record<ActivityLevel, number>> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
};

export const FITNESS_GOAL_TO_ENERGY_GOAL: Readonly<
  Record<FitnessGoal, EnergyGoalType>
> = {
  FAT_LOSS: 'CUT',
  MUSCLE_GAIN: 'BULK',
  STRENGTH: 'MAINTAIN',
  RECOMPOSITION: 'MAINTAIN',
  MAINTENANCE: 'MAINTAIN',
  ENDURANCE: 'MAINTAIN',
};

export type OnboardingFieldErrorCode =
  | 'INVALID_TRAINING_INTEREST'
  | 'INVALID_DISPLAY_NAME'
  | 'INVALID_USERNAME'
  | 'INVALID_AVATAR_URL'
  | 'INVALID_BIO'
  | 'INVALID_ACCOUNT_VISIBILITY'
  | 'INVALID_LOCALE'
  | 'INVALID_WEIGHT_UNIT'
  | 'INVALID_DISTANCE_UNIT'
  | 'INVALID_MEASUREMENT_UNIT'
  | 'INVALID_BIRTH_DATE'
  | 'INVALID_BIOLOGICAL_SEX'
  | 'INVALID_HEIGHT'
  | 'INVALID_WEIGHT'
  | 'INVALID_TARGET_WEIGHT'
  | 'INVALID_FITNESS_GOAL'
  | 'INVALID_ACTIVITY_LEVEL'
  | 'INVALID_LIFTING_EXPERIENCE'
  | 'INVALID_WEEKLY_SESSIONS'
  | 'INVALID_EQUIPMENT'
  | 'INVALID_DIETARY_PREFERENCES'
  | 'INVALID_ALLERGENS';

export type OnboardingFieldErrors = Partial<
  Record<OnboardingProfileField, OnboardingFieldErrorCode>
>;

export interface StepValidationResult {
  valid: boolean;
  errors: OnboardingFieldErrors;
}

export interface ValidateStepOptions {
  nowDate?: string | Date;
  throwOnError?: boolean;
  firstRun?: boolean;
}

export interface EnergyGoalPreview extends EnergyGoalResult {
  ageYears: number;
  activityFactor: number;
  goalType: EnergyGoalType;
  biologicalSex: ProfileBiologicalSex;
}

function parseIsoCalendarDate(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function resolveReferenceCalendarDate(nowDate?: string | Date): {
  year: number;
  month: number;
  day: number;
} {
  if (typeof nowDate === 'string') {
    const parsedDateOnly = parseIsoCalendarDate(nowDate.slice(0, 10));
    if (parsedDateOnly) return parsedDateOnly;
    const ms = Date.parse(nowDate);
    if (Number.isFinite(ms)) {
      const d = new Date(ms);
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
      };
    }
  } else if (nowDate instanceof Date && Number.isFinite(nowDate.getTime())) {
    return {
      year: nowDate.getUTCFullYear(),
      month: nowDate.getUTCMonth() + 1,
      day: nowDate.getUTCDate(),
    };
  }
  const now = new Date();
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  };
}

/**
 * Compute full completed years from an ISO `YYYY-MM-DD` birth date relative to `nowDate`.
 * Returns `null` when the date is malformed, nonexistent (e.g. `2026-02-30`), or in the future.
 */
export function computeAgeYears(
  birthDate: string,
  nowDate?: string | Date,
): number | null {
  const birth = parseIsoCalendarDate(birthDate);
  if (!birth) return null;
  const ref = resolveReferenceCalendarDate(nowDate);
  let age = ref.year - birth.year;
  if (
    ref.month < birth.month ||
    (ref.month === birth.month && ref.day < birth.day)
  ) {
    age -= 1;
  }
  if (age < 0) return null;
  return age;
}

/**
 * Normalize equipment selections into unique canonical taxonomy IDs when possible.
 * Unknown values are preserved trimmed so validation can explicitly reject them.
 */
export function canonicalizeEquipmentKeys(values: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const canonical = taxonomyEntry(equipment, trimmed)?.id ?? trimmed;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

export function clampOnboardingStepIndex(
  step: number | undefined,
): OnboardingStepIndex {
  if (typeof step !== 'number' || !Number.isFinite(step)) return 0;
  const floored = Math.floor(step);
  if (floored <= 0) return 0;
  if (floored >= ONBOARDING_STEP_COUNT - 1) return 5;
  return floored as OnboardingStepIndex;
}

export function isOnboardingStepIndex(
  step: number,
): step is OnboardingStepIndex {
  return Number.isInteger(step) && step >= 0 && step < ONBOARDING_STEP_COUNT;
}

function isIncludedIn<T extends string>(
  values: readonly T[],
  candidate: unknown,
): candidate is T {
  return (
    typeof candidate === 'string' &&
    (values as readonly string[]).includes(candidate)
  );
}

function validateStringList(
  value: unknown,
  maxItems: number,
  maxItemLength: number,
): boolean {
  if (!Array.isArray(value) || value.length > maxItems) return false;
  return value.every(
    (item) =>
      typeof item === 'string' &&
      item.trim().length >= 1 &&
      item.trim().length <= maxItemLength,
  );
}

function validateField(
  field: OnboardingProfileField,
  draft: OnboardingProfilePatch,
  errors: OnboardingFieldErrors,
  options?: ValidateStepOptions,
): void {
  const value = draft[field];
  if (value === undefined || value === null) {
    if (field === 'liftingExperience' && draft.trainingInterest === 'running')
      return;
    if (options?.firstRun) {
      const error = REQUIRED_ON_FIRST_RUN[field];
      if (error) errors[field] = error;
    }
    return;
  }

  switch (field) {
    case 'trainingInterest':
      if (!trainingInterestSchema.safeParse(value).success) {
        errors.trainingInterest = 'INVALID_TRAINING_INTEREST';
      }
      break;
    case 'displayName':
      if (
        typeof value !== 'string' ||
        value.trim().length < 1 ||
        value.trim().length > 80
      ) {
        errors.displayName = 'INVALID_DISPLAY_NAME';
      }
      break;
    case 'username':
      if (
        typeof value !== 'string' ||
        !usernameSchema.safeParse(value).success
      ) {
        errors.username = 'INVALID_USERNAME';
      }
      break;
    case 'avatarUrl':
      if (
        typeof value !== 'string' ||
        value.trim().length < 1 ||
        value.trim().length > 2000
      ) {
        errors.avatarUrl = 'INVALID_AVATAR_URL';
      }
      break;
    case 'bio':
      if (typeof value !== 'string' || value.trim().length > 240) {
        errors.bio = 'INVALID_BIO';
      }
      break;
    case 'accountVisibility':
      if (!accountVisibilitySchema.safeParse(value).success) {
        errors.accountVisibility = 'INVALID_ACCOUNT_VISIBILITY';
      }
      break;
    case 'locale':
      if (!isIncludedIn(profileLocaleValues, value)) {
        errors.locale = 'INVALID_LOCALE';
      }
      break;
    case 'weightUnit':
      if (!isIncludedIn(weightUnitValues, value)) {
        errors.weightUnit = 'INVALID_WEIGHT_UNIT';
      }
      break;
    case 'distanceUnit':
      if (!isIncludedIn(distanceUnitValues, value)) {
        errors.distanceUnit = 'INVALID_DISTANCE_UNIT';
      }
      break;
    case 'measurementUnit':
      if (!isIncludedIn(bodyMeasurementUnitValues, value)) {
        errors.measurementUnit = 'INVALID_MEASUREMENT_UNIT';
      }
      break;
    case 'birthDate': {
      if (typeof value !== 'string') {
        errors.birthDate = 'INVALID_BIRTH_DATE';
        break;
      }
      const age = computeAgeYears(value, options?.nowDate);
      if (age === null || age < 10 || age > 120) {
        errors.birthDate = 'INVALID_BIRTH_DATE';
      }
      break;
    }
    case 'biologicalSex':
      if (!isIncludedIn(profileBiologicalSexValues, value)) {
        errors.biologicalSex = 'INVALID_BIOLOGICAL_SEX';
      }
      break;
    case 'heightCm':
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 50 ||
        value > 280
      ) {
        errors.heightCm = 'INVALID_HEIGHT';
      }
      break;
    case 'weightKg':
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 10 ||
        value > 500
      ) {
        errors.weightKg = 'INVALID_WEIGHT';
      }
      break;
    case 'targetWeightKg':
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 10 ||
        value > 500
      ) {
        errors.targetWeightKg = 'INVALID_TARGET_WEIGHT';
      }
      break;
    case 'fitnessGoal':
      if (!isIncludedIn(fitnessGoalValues, value)) {
        errors.fitnessGoal = 'INVALID_FITNESS_GOAL';
      }
      break;
    case 'activityLevel':
      if (!isIncludedIn(activityLevelValues, value)) {
        errors.activityLevel = 'INVALID_ACTIVITY_LEVEL';
      }
      break;
    case 'liftingExperience':
      if (!isIncludedIn(liftingExperienceValues, value)) {
        errors.liftingExperience = 'INVALID_LIFTING_EXPERIENCE';
      }
      break;
    case 'weeklySessions':
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 14
      ) {
        errors.weeklySessions = 'INVALID_WEEKLY_SESSIONS';
      }
      break;
    case 'availableEquipment':
      if (
        !Array.isArray(value) ||
        value.length > 40 ||
        !value.every(
          (item) =>
            typeof item === 'string' && CANONICAL_EQUIPMENT_KEY_SET.has(item),
        )
      ) {
        errors.availableEquipment = 'INVALID_EQUIPMENT';
      }
      break;
    case 'dietaryPreferences':
      if (!validateStringList(value, 30, 80)) {
        errors.dietaryPreferences = 'INVALID_DIETARY_PREFERENCES';
      }
      break;
    case 'allergens':
      if (!validateStringList(value, 40, 80)) {
        errors.allergens = 'INVALID_ALLERGENS';
      }
      break;
  }
}

const ALL_PROFILE_FIELDS: readonly OnboardingProfileField[] = [
  ...ONBOARDING_STEPS.flatMap((step) => step.fields),
  'bio',
  'accountVisibility',
];

const REQUIRED_ON_FIRST_RUN: OnboardingFieldErrors = {
  displayName: 'INVALID_DISPLAY_NAME',
  fitnessGoal: 'INVALID_FITNESS_GOAL',
  activityLevel: 'INVALID_ACTIVITY_LEVEL',
  liftingExperience: 'INVALID_LIFTING_EXPERIENCE',
  weeklySessions: 'INVALID_WEEKLY_SESSIONS',
};

/** The profile records the last submitted step. Check incomplete legacy drafts before resuming. */
export function resumeFirstRunStep(
  profile?: Partial<UserProfile> | null,
  nowDate?: string,
): OnboardingStepIndex {
  if (profile?.onboardingStep === undefined) return 0;
  const next = clampOnboardingStepIndex(profile.onboardingStep + 1);
  for (const { index } of ONBOARDING_STEPS) {
    if (index >= next) break;
    if (
      !validateOnboardingStep(index, profile, { nowDate, firstRun: true }).valid
    ) {
      return index;
    }
  }
  return next;
}

/**
 * Patches remain optional unless validating a full first-run form.
 */
export function validateProfilePatch(
  draft: OnboardingProfilePatch,
  options?: ValidateStepOptions,
): StepValidationResult {
  const errors: OnboardingFieldErrors = {};
  for (const field of ALL_PROFILE_FIELDS) {
    validateField(field, draft, errors, options);
  }
  const valid = Object.keys(errors).length === 0;
  if (!valid && options?.throwOnError) {
    throw new DomainError('INVALID_PROFILE');
  }
  return { valid, errors };
}

/**
 * Pure progressive step validator (§11). Every non-essential field is optional & skippable.
 * Pass `{ throwOnError: true }` to throw `DomainError('INVALID_PROFILE')` on invalid fields.
 */
export function validateOnboardingStep(
  step: number,
  draft: OnboardingProfilePatch,
  options?: ValidateStepOptions,
): StepValidationResult {
  if (!isOnboardingStepIndex(step)) {
    throw new DomainError('INVALID_PROFILE');
  }

  if (step === 5) {
    return validateProfilePatch(draft, options);
  }

  const definition = ONBOARDING_STEPS[step]!;
  const errors: OnboardingFieldErrors = {};
  for (const field of definition.fields) {
    validateField(field, draft, errors, options);
  }
  const valid = Object.keys(errors).length === 0;
  if (!valid && options?.throwOnError) {
    throw new DomainError('INVALID_PROFILE');
  }
  return { valid, errors };
}

/**
 * Normalize trimmed strings and deduplicated arrays before persistence.
 */
export function normalizeProfilePatch(
  patch: OnboardingProfilePatch,
): OnboardingProfilePatch {
  const normalized: OnboardingProfilePatch = { ...patch };

  if (typeof normalized.displayName === 'string') {
    normalized.displayName = normalized.displayName.trim();
  }
  if (typeof normalized.avatarUrl === 'string') {
    normalized.avatarUrl = normalized.avatarUrl.trim();
  }
  if (typeof normalized.bio === 'string') {
    normalized.bio = normalized.bio.trim();
  }
  if (Array.isArray(normalized.availableEquipment)) {
    normalized.availableEquipment = canonicalizeEquipmentKeys(
      normalized.availableEquipment,
    );
  }
  if (Array.isArray(normalized.dietaryPreferences)) {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const item of normalized.dietaryPreferences) {
      const trimmed = item.trim();
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        deduped.push(trimmed);
      }
    }
    normalized.dietaryPreferences = deduped;
  }
  if (Array.isArray(normalized.allergens)) {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const item of normalized.allergens) {
      const trimmed = item.trim();
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        deduped.push(trimmed);
      }
    }
    normalized.allergens = deduped;
  }

  return normalized;
}

/**
 * Map a `UserProfile` (or partial onboarding draft) into the transparent Mifflin-St Jeor
 * energy preview (`isMedicalAdvice: false`), or `null` when optional body metrics were skipped.
 */
export function buildEnergyGoalPreviewFromProfile(
  profile: Partial<UserProfile> | OnboardingProfilePatch | null | undefined,
  nowDate?: string | Date,
): EnergyGoalPreview | null {
  if (!profile) return null;

  const {
    birthDate,
    heightCm,
    weightKg,
    biologicalSex,
    activityLevel,
    fitnessGoal,
  } = profile;

  if (
    typeof birthDate !== 'string' ||
    typeof heightCm !== 'number' ||
    typeof weightKg !== 'number' ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(weightKg)
  ) {
    return null;
  }

  // `energyProfileSchema` requires weightKg >= 20 and ageYears in 10..120
  if (heightCm < 50 || heightCm > 280 || weightKg < 20 || weightKg > 500) {
    return null;
  }

  const ageYears = computeAgeYears(birthDate, nowDate);
  if (ageYears === null || ageYears < 10 || ageYears > 120) {
    return null;
  }

  const sex: ProfileBiologicalSex =
    biologicalSex && isIncludedIn(profileBiologicalSexValues, biologicalSex)
      ? biologicalSex
      : 'UNSPECIFIED';

  const activityFactor =
    activityLevel && isIncludedIn(activityLevelValues, activityLevel)
      ? ACTIVITY_LEVEL_FACTORS[activityLevel]
      : ACTIVITY_LEVEL_FACTORS.SEDENTARY;

  const goalType: EnergyGoalType =
    fitnessGoal && isIncludedIn(fitnessGoalValues, fitnessGoal)
      ? FITNESS_GOAL_TO_ENERGY_GOAL[fitnessGoal]
      : 'MAINTAIN';

  let result: EnergyGoalResult;
  try {
    result = calculateEnergyGoal({
      sex,
      ageYears,
      heightCm,
      weightKg,
      activityFactor,
      goalType,
    });
  } catch (error) {
    // Individually valid measurements can still yield an unusable estimate.
    if (error instanceof DomainError && error.code === 'INVALID_GOAL')
      return null;
    throw error;
  }

  return {
    ...result,
    ageYears,
    activityFactor,
    goalType,
    biologicalSex: sex,
  };
}
