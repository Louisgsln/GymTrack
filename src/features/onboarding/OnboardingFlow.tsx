import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { SportsProfile } from './SportsProfile';
import { ProfileActivity, ProfileGoals } from './ProfileGoals';
import { ProfileIdentity } from './ProfileIdentity';
import { ProfileMeasurements } from './ProfileMeasurements';
import { ProfileExperience } from './ProfileTraining';
import { TrainingInterestPicker } from './TrainingInterestPicker';
import { Button, Label, Row } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { EntryInput, EntryButton } from '../../components/EntryDesign';
import {
  ProfileHeading,
  EnergyDetails,
  Choice,
  Setting,
  ReviewGroup,
  SummaryRow,
  SessionCounter,
} from './ProfileControls';
import { tMineral } from '../../i18n/mineralCopy';
import { tOnboarding, type OnboardingMessageKey } from '../../i18n/onboarding';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { iconTile, inset, panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  activityLevelValues,
  bodyMeasurementUnitValues,
  distanceUnitValues,
  fitnessGoalValues,
  liftingExperienceValues,
  profileBiologicalSexValues,
  profileLocaleValues,
  weightUnitValues,
  type ActivityLevel,
  type FitnessGoal,
  type LiftingExperience,
  type ProfileBiologicalSex,
  type TrainingInterest,
  type UserProfile,
} from '../../types/authSync';
import { equipment, taxonomyLabel } from '../training/taxonomy';
import {
  ALLERGEN_PRESETS,
  buildEnergyGoalPreviewFromProfile,
  clampOnboardingStepIndex,
  DIETARY_PREFERENCE_PRESETS,
  ONBOARDING_STEP_COUNT,
  ONBOARDING_STEPS,
  resumeFirstRunStep,
  validateOnboardingStep,
  validateProfilePatch,
  type AllergenPreset,
  type DietaryPreferencePreset,
  type OnboardingFieldErrorCode,
  type OnboardingFieldErrors,
  type OnboardingProfilePatch,
  type OnboardingStepId,
  type OnboardingStepIndex,
  type WizardDraftState,
} from './model';

export interface OnboardingFlowProps {
  initialProfile?: Partial<UserProfile> | null;
  initialStep?: OnboardingStepIndex;
  firstRun?: boolean;
  cloudProfile?: boolean;
  onStepChange?: (step: OnboardingStepIndex) => void;
  locale?: 'fr' | 'en';
  nowDate?: string;
  onSaveStep?: (
    step: OnboardingStepIndex,
    patch: OnboardingProfilePatch,
  ) => Promise<void> | void;
  onComplete?: (
    draft: OnboardingProfilePatch,
    applyEnergyGoal?: boolean,
  ) => Promise<void> | void;
  onSkipAll?: () => Promise<void> | void;
  onLocaleChange?: (locale: 'fr' | 'en') => void;
  onWeightUnitChange?: (unit: (typeof weightUnitValues)[number]) => void;
}

const STEP_TITLE_KEYS: Record<OnboardingStepId, OnboardingMessageKey> = {
  IDENTITY: 'onboarding.step.IDENTITY.title',
  BODY_METRICS: 'onboarding.step.BODY_METRICS.title',
  GOALS_ACTIVITY: 'onboarding.step.GOALS_ACTIVITY.title',
  TRAINING_PROFILE: 'onboarding.step.TRAINING_PROFILE.title',
  DIETARY_ALLERGENS: 'onboarding.step.DIETARY_ALLERGENS.title',
  REVIEW: 'onboarding.step.REVIEW.title',
};

const STEP_SUBTITLE_KEYS: Record<OnboardingStepId, OnboardingMessageKey> = {
  IDENTITY: 'onboarding.step.IDENTITY.subtitle',
  BODY_METRICS: 'onboarding.step.BODY_METRICS.subtitle',
  GOALS_ACTIVITY: 'onboarding.step.GOALS_ACTIVITY.subtitle',
  TRAINING_PROFILE: 'onboarding.step.TRAINING_PROFILE.subtitle',
  DIETARY_ALLERGENS: 'onboarding.step.DIETARY_ALLERGENS.subtitle',
  REVIEW: 'onboarding.step.REVIEW.subtitle',
};

const SEX_LABEL_KEYS: Record<ProfileBiologicalSex, OnboardingMessageKey> = {
  MALE: 'onboarding.sex.MALE',
  FEMALE: 'onboarding.sex.FEMALE',
  UNSPECIFIED: 'onboarding.sex.UNSPECIFIED',
};

const GOAL_LABEL_KEYS: Record<FitnessGoal, OnboardingMessageKey> = {
  FAT_LOSS: 'onboarding.goal.FAT_LOSS',
  MUSCLE_GAIN: 'onboarding.goal.MUSCLE_GAIN',
  STRENGTH: 'onboarding.goal.STRENGTH',
  RECOMPOSITION: 'onboarding.goal.RECOMPOSITION',
  MAINTENANCE: 'onboarding.goal.MAINTENANCE',
  ENDURANCE: 'onboarding.goal.ENDURANCE',
};

const ACTIVITY_LABEL_KEYS: Record<ActivityLevel, OnboardingMessageKey> = {
  SEDENTARY: 'onboarding.activity.SEDENTARY',
  LIGHT: 'onboarding.activity.LIGHT',
  MODERATE: 'onboarding.activity.MODERATE',
  ACTIVE: 'onboarding.activity.ACTIVE',
  VERY_ACTIVE: 'onboarding.activity.VERY_ACTIVE',
};

const EXPERIENCE_LABEL_KEYS: Record<LiftingExperience, OnboardingMessageKey> = {
  BEGINNER: 'onboarding.experience.BEGINNER',
  INTERMEDIATE: 'onboarding.experience.INTERMEDIATE',
  ADVANCED: 'onboarding.experience.ADVANCED',
};

const DIET_LABEL_KEYS: Record<DietaryPreferencePreset, OnboardingMessageKey> = {
  vegetarian: 'onboarding.diet.vegetarian',
  vegan: 'onboarding.diet.vegan',
  pescatarian: 'onboarding.diet.pescatarian',
  halal: 'onboarding.diet.halal',
  kosher: 'onboarding.diet.kosher',
  high_protein: 'onboarding.diet.high_protein',
  gluten_free: 'onboarding.diet.gluten_free',
  dairy_free: 'onboarding.diet.dairy_free',
};

const ALLERGEN_LABEL_KEYS: Record<AllergenPreset, OnboardingMessageKey> = {
  peanuts: 'onboarding.allergen.peanuts',
  tree_nuts: 'onboarding.allergen.tree_nuts',
  milk: 'onboarding.allergen.milk',
  eggs: 'onboarding.allergen.eggs',
  soy: 'onboarding.allergen.soy',
  wheat: 'onboarding.allergen.wheat',
  fish: 'onboarding.allergen.fish',
  shellfish: 'onboarding.allergen.shellfish',
  sesame: 'onboarding.allergen.sesame',
};

const ERROR_MESSAGE_KEYS: Record<
  OnboardingFieldErrorCode,
  OnboardingMessageKey
> = {
  INVALID_TRAINING_INTEREST: 'onboarding.error.INVALID_TRAINING_INTEREST',
  INVALID_DISPLAY_NAME: 'onboarding.error.INVALID_DISPLAY_NAME',
  INVALID_USERNAME: 'onboarding.error.INVALID_USERNAME',
  INVALID_AVATAR_URL: 'onboarding.error.INVALID_AVATAR_URL',
  INVALID_BIO: 'onboarding.error.INVALID_BIO',
  INVALID_ACCOUNT_VISIBILITY: 'onboarding.error.INVALID_ACCOUNT_VISIBILITY',
  INVALID_LOCALE: 'onboarding.error.INVALID_LOCALE',
  INVALID_WEIGHT_UNIT: 'onboarding.error.INVALID_WEIGHT_UNIT',
  INVALID_DISTANCE_UNIT: 'onboarding.error.INVALID_DISTANCE_UNIT',
  INVALID_MEASUREMENT_UNIT: 'onboarding.error.INVALID_MEASUREMENT_UNIT',
  INVALID_BIRTH_DATE: 'onboarding.error.INVALID_BIRTH_DATE',
  INVALID_BIOLOGICAL_SEX: 'onboarding.error.INVALID_BIOLOGICAL_SEX',
  INVALID_HEIGHT: 'onboarding.error.INVALID_HEIGHT',
  INVALID_WEIGHT: 'onboarding.error.INVALID_WEIGHT',
  INVALID_TARGET_WEIGHT: 'onboarding.error.INVALID_TARGET_WEIGHT',
  INVALID_FITNESS_GOAL: 'onboarding.error.INVALID_FITNESS_GOAL',
  INVALID_ACTIVITY_LEVEL: 'onboarding.error.INVALID_ACTIVITY_LEVEL',
  INVALID_LIFTING_EXPERIENCE: 'onboarding.error.INVALID_LIFTING_EXPERIENCE',
  INVALID_WEEKLY_SESSIONS: 'onboarding.error.INVALID_WEEKLY_SESSIONS',
  INVALID_EQUIPMENT: 'onboarding.error.INVALID_EQUIPMENT',
  INVALID_DIETARY_PREFERENCES: 'onboarding.error.INVALID_DIETARY_PREFERENCES',
  INVALID_ALLERGENS: 'onboarding.error.INVALID_ALLERGENS',
};

const CM_PER_INCH = 2.54;
const LB_PER_KG = 2.20462262185;
const BIRTH_YEAR_PRESETS = [1975, 1985, 1990, 1995, 2000] as const;
const BIRTH_YEAR_MIN = 1920;
const BIRTH_YEAR_DEFAULT = 1995;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function resolveMaxBirthYear(nowDate?: string): number {
  const refYear =
    nowDate && ISO_DATE_RE.test(nowDate)
      ? Number(nowDate.slice(0, 4))
      : new Date().getFullYear();
  return Math.max(BIRTH_YEAR_MIN, refYear - 13);
}

function clampBirthDay(year: number, month: number, day: number): number {
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Math.min(Math.max(1, day), maxDay);
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function applyBirthYear(
  currentBirthDate: string,
  targetYear: number,
  maxYear: number,
): string {
  const clampedYear = Math.min(maxYear, Math.max(BIRTH_YEAR_MIN, targetYear));
  const match = ISO_DATE_RE.exec(currentBirthDate.trim());
  if (match) {
    const month = Math.min(12, Math.max(1, Number(match[2])));
    const day = clampBirthDay(clampedYear, month, Number(match[3]));
    return formatIsoDate(clampedYear, month, day);
  }
  return formatIsoDate(clampedYear, 1, 1);
}

function stepBirthYear(
  currentBirthDate: string,
  deltaYears: number,
  maxYear: number,
): string {
  const match = ISO_DATE_RE.exec(currentBirthDate.trim());
  const baseYear = match ? Number(match[1]) : BIRTH_YEAR_DEFAULT;
  return applyBirthYear(currentBirthDate, baseYear + deltaYears, maxYear);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatMetricInput(value: number): string {
  return String(roundOneDecimal(value));
}

function convertNumericText(
  raw: string,
  convert: (value: number) => number,
): string {
  const parsed = parseOptionalNumber(raw);
  if (parsed === undefined || !Number.isFinite(parsed)) return raw;
  return formatMetricInput(convert(parsed));
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    return Number.NaN;
  }
  return Number(normalized);
}

function toggleListValue(list: readonly string[], item: string): string[] {
  return list.includes(item)
    ? list.filter((entry) => entry !== item)
    : [...list, item];
}

function buildStepPatch(
  step: OnboardingStepIndex,
  state: WizardDraftState,
): OnboardingProfilePatch {
  switch (step) {
    case 0: {
      const patch: OnboardingProfilePatch = {
        trainingInterest: state.trainingInterest,
        locale: state.locale,
        weightUnit: state.weightUnit,
        distanceUnit: state.distanceUnit,
        measurementUnit: state.measurementUnit,
      };
      const displayName = state.displayName.trim();
      if (displayName) patch.displayName = displayName;
      const username = state.username.trim();
      if (username) patch.username = username;
      return patch;
    }
    case 1: {
      const patch: OnboardingProfilePatch = {};
      const birthDate = state.birthDate.trim();
      if (birthDate) patch.birthDate = birthDate;
      if (state.biologicalSex) patch.biologicalSex = state.biologicalSex;
      const heightRaw = parseOptionalNumber(state.heightCmText);
      if (heightRaw !== undefined) {
        patch.heightCm =
          Number.isFinite(heightRaw) && state.measurementUnit === 'in'
            ? roundOneDecimal(heightRaw * CM_PER_INCH)
            : heightRaw;
      }
      const weightRaw = parseOptionalNumber(state.weightKgText);
      if (weightRaw !== undefined) {
        patch.weightKg =
          Number.isFinite(weightRaw) && state.weightUnit === 'lb'
            ? roundOneDecimal(weightRaw / LB_PER_KG)
            : weightRaw;
      }
      const targetWeightRaw = parseOptionalNumber(state.targetWeightKgText);
      if (targetWeightRaw !== undefined) {
        patch.targetWeightKg =
          Number.isFinite(targetWeightRaw) && state.weightUnit === 'lb'
            ? roundOneDecimal(targetWeightRaw / LB_PER_KG)
            : targetWeightRaw;
      }
      return patch;
    }
    case 2: {
      const patch: OnboardingProfilePatch = {};
      if (state.fitnessGoal) patch.fitnessGoal = state.fitnessGoal;
      if (state.activityLevel) patch.activityLevel = state.activityLevel;
      return patch;
    }
    case 3: {
      const patch: OnboardingProfilePatch = {};
      const weeklySessions = parseOptionalNumber(state.weeklySessionsText);
      if (weeklySessions !== undefined) patch.weeklySessions = weeklySessions;
      if (state.trainingInterest === 'running') return patch;
      if (state.liftingExperience) {
        patch.liftingExperience = state.liftingExperience;
      }
      if (state.availableEquipment.length > 0) {
        patch.availableEquipment = [...state.availableEquipment];
      }
      return patch;
    }
    case 4: {
      const patch: OnboardingProfilePatch = {};
      if (state.dietaryPreferences.length > 0) {
        patch.dietaryPreferences = [...state.dietaryPreferences];
      }
      if (state.allergens.length > 0) {
        patch.allergens = [...state.allergens];
      }
      return patch;
    }
    case 5:
      return buildFullPatch(state);
  }
}

function buildFullPatch(state: WizardDraftState): OnboardingProfilePatch {
  return {
    ...buildStepPatch(0, state),
    ...buildStepPatch(1, state),
    ...buildStepPatch(2, state),
    ...buildStepPatch(3, state),
    ...buildStepPatch(4, state),
  };
}

/** A blank field normally means "unchanged". Send null for answers explicitly erased on a revisit. */
function includeRemovedAnswers(
  step: OnboardingStepIndex,
  patch: OnboardingProfilePatch,
  saved: OnboardingProfilePatch,
): OnboardingProfilePatch {
  const result = { ...patch };
  for (const field of ONBOARDING_STEPS[step]!.fields) {
    if (
      field !== 'avatarUrl' &&
      saved[field] != null &&
      patch[field] === undefined
    ) {
      result[field] = null;
    }
  }
  return result;
}

function birthDateText(iso: string, locale: 'fr' | 'en'): string {
  const match = ISO_DATE_RE.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  return locale === 'fr'
    ? `${day}/${month}/${year}`
    : `${month}/${day}/${year}`;
}

function readBirthDate(value: string, locale: 'fr' | 'en'): string {
  if (ISO_DATE_RE.test(value.trim())) return value.trim();
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length !== 8)
    return digits
      .match(/^(\d{0,2})(\d{0,2})(\d*)$/)!
      .slice(1)
      .filter(Boolean)
      .join('/');
  const first = digits.slice(0, 2);
  const second = digits.slice(2, 4);
  const year = digits.slice(4);
  return locale === 'fr'
    ? `${year}-${second}-${first}`
    : `${year}-${first}-${second}`;
}

function InlineError({ message }: { message?: string }) {
  const c = useTheme();
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      style={{ color: c.danger, fontSize: typography.caption }}
    >
      {message}
    </Text>
  );
}

/**
 * Prop-driven 6-step progressive onboarding wizard (§11).
 * Every optional step can be skipped, inline validation guides fixes,
 * and async callbacks are protected by a double-tap guard.
 */
export function OnboardingFlow({
  initialProfile,
  initialStep,
  firstRun = false,
  cloudProfile = false,
  onStepChange,
  locale = 'fr',
  nowDate,
  onSaveStep,
  onComplete,
  onSkipAll,
  onLocaleChange,
  onWeightUnitChange,
}: OnboardingFlowProps) {
  const c = useTheme();
  const profileMode = !firstRun && !!initialProfile?.onboardingCompleted;
  const [step, setStep] = useState<OnboardingStepIndex>(() =>
    profileMode
      ? 5
      : initialStep !== undefined
        ? clampOnboardingStepIndex(initialStep)
        : firstRun
          ? resumeFirstRunStep(initialProfile, nowDate)
          : clampOnboardingStepIndex(initialProfile?.onboardingStep),
  );
  const [savedAnswers, setSavedAnswers] = useState<OnboardingProfilePatch>(
    initialProfile ?? {},
  );
  const [applyEnergyGoal, setApplyEnergyGoal] = useState(false);
  const previousStep = useRef(step);
  useEffect(() => {
    if (profileMode || previousStep.current === step) return;
    previousStep.current = step;
    onStepChange?.(step);
  }, [step, onStepChange, profileMode]);
  const [draft, setDraft] = useState<WizardDraftState>(() => {
    const initialWeightUnit = profileMode
      ? usePreferences.getState().weightUnit
      : (initialProfile?.weightUnit ?? usePreferences.getState().weightUnit);
    const initialMeasurementUnit = initialProfile?.measurementUnit ?? 'cm';
    return {
      trainingInterest: initialProfile?.trainingInterest ?? 'both',
      displayName: initialProfile?.displayName ?? '',
      username: initialProfile?.username ?? '',
      locale: profileMode ? locale : (initialProfile?.locale ?? locale),
      weightUnit: initialWeightUnit,
      distanceUnit: initialProfile?.distanceUnit ?? 'km',
      measurementUnit: initialMeasurementUnit,
      birthDate: initialProfile?.birthDate ?? '',
      biologicalSex: initialProfile?.biologicalSex,
      heightCmText:
        initialProfile?.heightCm !== undefined
          ? initialMeasurementUnit === 'in'
            ? formatMetricInput(initialProfile.heightCm / CM_PER_INCH)
            : String(initialProfile.heightCm)
          : '',
      weightKgText:
        initialProfile?.weightKg !== undefined
          ? initialWeightUnit === 'lb'
            ? formatMetricInput(initialProfile.weightKg * LB_PER_KG)
            : String(initialProfile.weightKg)
          : '',
      targetWeightKgText:
        initialProfile?.targetWeightKg !== undefined
          ? initialWeightUnit === 'lb'
            ? formatMetricInput(initialProfile.targetWeightKg * LB_PER_KG)
            : String(initialProfile.targetWeightKg)
          : '',
      fitnessGoal: initialProfile?.fitnessGoal,
      activityLevel: initialProfile?.activityLevel,
      liftingExperience: initialProfile?.liftingExperience,
      weeklySessionsText:
        initialProfile?.weeklySessions !== undefined
          ? String(initialProfile.weeklySessions)
          : '',
      availableEquipment: initialProfile?.availableEquipment
        ? [...initialProfile.availableEquipment]
        : [],
      dietaryPreferences: initialProfile?.dietaryPreferences
        ? [...initialProfile.dietaryPreferences]
        : [],
      allergens: initialProfile?.allergens ? [...initialProfile.allergens] : [],
    };
  });
  const [reviewSnapshot, setReviewSnapshot] = useState<WizardDraftState | null>(
    null,
  );
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const activeLocale = draft.locale;
  const runningOnly = draft.trainingInterest === 'running';
  const localBirthDate = firstRun || profileMode;
  const stepDef = ONBOARDING_STEPS[step]!;

  const fullPatch = useMemo(() => buildFullPatch(draft), [draft]);
  const energySource = profileMode
    ? savedAnswers
    : step === 5
      ? fullPatch
      : null;
  const energyPreview = useMemo(() => {
    const preview = buildEnergyGoalPreviewFromProfile(energySource, nowDate);
    return (firstRun || profileMode) && preview && preview.ageYears < 18
      ? null
      : preview;
  }, [energySource, nowDate, firstRun, profileMode]);
  const optionalStep = step === 1 || step === 4;
  const canSkipStep =
    !firstRun ||
    (optionalStep &&
      !stepDef.fields.some((field) => savedAnswers[field] != null));
  const activeErrors =
    Object.keys(fieldErrors).length > 0
      ? validateOnboardingStep(step, fullPatch, { nowDate, firstRun }).errors
      : fieldErrors;

  const errorText = (
    field: keyof OnboardingFieldErrors,
  ): string | undefined => {
    const code = activeErrors[field];
    if (!code) return undefined;
    if (firstRun && fullPatch[field] == null) {
      return tOnboarding(activeLocale, 'onboarding.error.required');
    }
    if (localBirthDate && code === 'INVALID_BIRTH_DATE') {
      return tOnboarding(activeLocale, 'onboarding.error.birthDateLocal');
    }
    if (code === 'INVALID_HEIGHT' && draft.measurementUnit === 'in') {
      return tOnboarding(activeLocale, 'onboarding.error.INVALID_HEIGHT_IN');
    }
    if (code === 'INVALID_WEIGHT' && draft.weightUnit === 'lb') {
      return tOnboarding(activeLocale, 'onboarding.error.INVALID_WEIGHT_LB');
    }
    if (code === 'INVALID_TARGET_WEIGHT' && draft.weightUnit === 'lb') {
      return tOnboarding(
        activeLocale,
        'onboarding.error.INVALID_TARGET_WEIGHT_LB',
      );
    }
    return tOnboarding(activeLocale, ERROR_MESSAGE_KEYS[code]);
  };

  const runGuarded = async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await work();
    } catch {
      setSubmitError(tOnboarding(activeLocale, 'onboarding.error.saveFailed'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const editStep = (index: OnboardingStepIndex) => {
    if (busyRef.current) return;
    setReviewSnapshot(draft);
    setSubmitError(null);
    setFieldErrors({});
    setStep(index);
  };

  const selectInterest = (trainingInterest: TrainingInterest) => {
    if (busyRef.current || trainingInterest === draft.trainingInterest) return;
    if (!profileMode) {
      setDraft((prev) => ({ ...prev, trainingInterest }));
      return;
    }
    void runGuarded(async () => {
      await onSaveStep?.(0, { trainingInterest });
      setDraft((prev) => ({ ...prev, trainingInterest }));
      setSavedAnswers((prev) => ({ ...prev, trainingInterest }));
    });
  };

  const handleBack = useCallback(() => {
    if (busyRef.current) return;
    setFieldErrors({});
    setSubmitError(null);
    if (reviewSnapshot) {
      if (!profileMode && activeLocale !== reviewSnapshot.locale)
        onLocaleChange?.(reviewSnapshot.locale);
      if (!profileMode && draft.weightUnit !== reviewSnapshot.weightUnit) {
        usePreferences.setState({ weightUnit: reviewSnapshot.weightUnit });
        onWeightUnitChange?.(reviewSnapshot.weightUnit);
      }
      setDraft(reviewSnapshot);
      setReviewSnapshot(null);
      setStep(5);
      return;
    }
    setApplyEnergyGoal(false);
    setStep((prev) => clampOnboardingStepIndex(prev - 1));
  }, [
    activeLocale,
    draft.weightUnit,
    onLocaleChange,
    onWeightUnitChange,
    reviewSnapshot,
    profileMode,
  ]);
  useEffect(() => {
    if (
      profileMode ||
      (!reviewSnapshot && step === 0) ||
      typeof BackHandler?.addEventListener !== 'function'
    )
      return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [step, handleBack, reviewSnapshot, profileMode]);

  const handleNext = () => {
    if (busyRef.current || step >= ONBOARDING_STEP_COUNT - 1) return;
    const answers = buildStepPatch(step, draft);
    const patch =
      firstRun || reviewSnapshot
        ? includeRemovedAnswers(step, answers, savedAnswers)
        : answers;
    // Hidden fields aren't cleared when a different sport is selected.
    if (profileMode && step === 0) {
      delete patch.trainingInterest;
      if (savedAnswers.username) delete patch.username;
    }
    if (step === 3) {
      if (profileMode || runningOnly) delete patch.availableEquipment;
      if (runningOnly) delete patch.liftingExperience;
    }
    const validation = validateOnboardingStep(
      step,
      { ...patch, trainingInterest: draft.trainingInterest },
      { nowDate, firstRun },
    );
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }
    setFieldErrors({});
    void runGuarded(async () => {
      await onSaveStep?.(step, patch);
      if (profileMode && step === 0 && reviewSnapshot) {
        if (activeLocale !== reviewSnapshot.locale)
          onLocaleChange?.(activeLocale);
        if (draft.weightUnit !== reviewSnapshot.weightUnit) {
          usePreferences.setState({ weightUnit: draft.weightUnit });
          onWeightUnitChange?.(draft.weightUnit);
        }
      }
      setSavedAnswers((prev) => ({ ...prev, ...patch }));
      if (reviewSnapshot) {
        setApplyEnergyGoal(false);
        setReviewSnapshot(null);
        setStep(5);
      } else setStep((prev) => clampOnboardingStepIndex(prev + 1));
    });
  };

  const handleSkipStep = () => {
    if (busyRef.current || step >= ONBOARDING_STEP_COUNT - 1 || !canSkipStep)
      return;
    setFieldErrors({});
    void runGuarded(async () => {
      await onSaveStep?.(step, {});
      if (firstRun) {
        setDraft((prev) =>
          step === 1
            ? {
                ...prev,
                birthDate: '',
                biologicalSex: undefined,
                heightCmText: '',
                weightKgText: '',
                targetWeightKgText: '',
              }
            : { ...prev, dietaryPreferences: [], allergens: [] },
        );
      }
      setStep((prev) => clampOnboardingStepIndex(prev + 1));
    });
  };

  const handleSkipAll = () => {
    if (busyRef.current || firstRun) return;
    setFieldErrors({});
    void runGuarded(async () => {
      await onSkipAll?.();
    });
  };

  const handleFinish = () => {
    if (busyRef.current) return;
    const patch = buildFullPatch(draft);
    const validation = validateProfilePatch(patch, { nowDate, firstRun });
    if (!validation.valid) {
      const invalid = ONBOARDING_STEPS.find(({ fields }) =>
        fields.some((field) => validation.errors[field]),
      );
      if (invalid) setStep(invalid.index);
      setFieldErrors(validation.errors);
      return;
    }
    setFieldErrors({});
    void runGuarded(async () => {
      if (firstRun)
        await onComplete?.(patch, Boolean(energyPreview && applyEnergyGoal));
      else await onComplete?.(patch);
    });
  };

  const notProvided = tOnboarding(
    activeLocale,
    'onboarding.review.notProvided',
  );

  function renderFields() {
    const selectWeightUnit = (unit: WizardDraftState['weightUnit']) => {
      setDraft((prev) => {
        if (prev.weightUnit === unit) return prev;
        const factor = unit === 'lb' ? LB_PER_KG : 1 / LB_PER_KG;
        return {
          ...prev,
          weightUnit: unit,
          weightKgText: convertNumericText(
            prev.weightKgText,
            (value) => value * factor,
          ),
          targetWeightKgText: convertNumericText(
            prev.targetWeightKgText,
            (value) => value * factor,
          ),
        };
      });
      if (profileMode) return;
      if (usePreferences.getState().weightUnit !== unit) {
        usePreferences.setState({ weightUnit: unit });
      }
      onWeightUnitChange?.(unit);
    };
    const selectMeasurementUnit = (unit: WizardDraftState['measurementUnit']) =>
      setDraft((prev) => {
        if (prev.measurementUnit === unit) return prev;
        const factor = unit === 'in' ? 1 / CM_PER_INCH : CM_PER_INCH;
        return {
          ...prev,
          measurementUnit: unit,
          heightCmText: convertNumericText(
            prev.heightCmText,
            (value) => value * factor,
          ),
        };
      });
    if (profileMode && step === 0) {
      return (
        <ProfileIdentity
          draft={draft}
          savedUsername={savedAnswers.username}
          disabled={busy}
          onChange={(changes) => setDraft((prev) => ({ ...prev, ...changes }))}
          onWeightUnitChange={selectWeightUnit}
          onMeasurementUnitChange={selectMeasurementUnit}
          errorText={errorText}
        />
      );
    }
    if (profileMode && step === 1) {
      return (
        <ProfileMeasurements
          draft={draft}
          birthDateText={birthDateText(draft.birthDate, activeLocale)}
          nowDate={nowDate}
          disabled={busy}
          onChange={(changes) => setDraft((prev) => ({ ...prev, ...changes }))}
          onChangeBirthDate={(text) =>
            setDraft((prev) => ({
              ...prev,
              // Keep partial input intact so adding separators cannot move the cursor mid-entry.
              birthDate:
                text.replace(/\D/g, '').length < 8
                  ? text
                  : readBirthDate(text, activeLocale),
            }))
          }
          errorText={errorText}
        />
      );
    }
    const selectExperience = (level: LiftingExperience) =>
      setDraft((prev) => ({
        ...prev,
        liftingExperience: prev.liftingExperience === level ? undefined : level,
      }));
    const setWeeklySessions = (weeklySessionsText: string) =>
      setDraft((prev) => ({ ...prev, weeklySessionsText }));
    if (profileMode && step === 3) {
      return (
        <View style={styles.profileFields}>
          {!runningOnly && (
            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.liftingExperience',
                )}
              </Text>
              <ProfileExperience
                locale={activeLocale}
                value={draft.liftingExperience}
                disabled={busy}
                onSelect={selectExperience}
              />
              <InlineError message={errorText('liftingExperience')} />
            </View>
          )}
          <View style={styles.group}>
            <Text style={[styles.groupTitle, { color: c.text }]}>
              {tOnboarding(activeLocale, 'onboarding.sport.weeklySessions')}
            </Text>
            <SessionCounter
              standalone
              locale={activeLocale}
              disabled={busy}
              text={draft.weeklySessionsText}
              onChange={setWeeklySessions}
            />
            <InlineError message={errorText('weeklySessions')} />
          </View>
        </View>
      );
    }
    const selectGoal = (goal: FitnessGoal) =>
      setDraft((prev) => ({
        ...prev,
        fitnessGoal: prev.fitnessGoal === goal ? undefined : goal,
      }));
    const selectActivity = (level: ActivityLevel) =>
      setDraft((prev) => ({
        ...prev,
        activityLevel: prev.activityLevel === level ? undefined : level,
      }));
    return (
      <>
        {/* Step 0: IDENTITY & UNITS */}
        {step === 0 && (
          <>
            <TrainingInterestPicker
              locale={activeLocale}
              value={draft.trainingInterest}
              disabled={busy}
              onSelect={selectInterest}
            />
            <InlineError message={errorText('trainingInterest')} />
            <View style={styles.section}>
              <EntryInput
                inputID="onboarding-display-name"
                icon="circle-user-round"
                maxLength={80}
                editable={!busy}
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.displayName',
                )}
                placeholder={tOnboarding(
                  activeLocale,
                  'onboarding.field.displayNamePlaceholder',
                )}
                value={draft.displayName}
                onChangeText={(text) =>
                  setDraft((prev) => ({ ...prev, displayName: text }))
                }
              />
              <InlineError message={errorText('displayName')} />

              <EntryInput
                label={tOnboarding(
                  activeLocale,
                  firstRun
                    ? 'onboarding.field.optionalUsername'
                    : 'onboarding.field.username',
                )}
                inputID="onboarding-username"
                icon="at"
                editable={!busy}
                maxLength={32}
                placeholder={tOnboarding(
                  activeLocale,
                  'onboarding.field.usernamePlaceholder',
                )}
                autoCapitalize="none"
                autoCorrect={false}
                value={draft.username}
                onChangeText={(text) =>
                  setDraft((prev) => ({ ...prev, username: text }))
                }
              />
              {draft.username.length > 0 && !errorText('username') && (
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  {tOnboarding(activeLocale, 'onboarding.field.usernameHelp')}
                </Text>
              )}
              <InlineError message={errorText('username')} />
            </View>
            <View style={[styles.settings, { borderColor: c.border }]}>
              <Setting
                icon="globe"
                title={tOnboarding(activeLocale, 'onboarding.field.locale')}
              >
                {profileLocaleValues.map((loc) => (
                  <Choice
                    segmented
                    key={loc}
                    label={tOnboarding(
                      activeLocale,
                      loc === 'fr'
                        ? 'onboarding.locale.fr'
                        : 'onboarding.locale.en',
                    )}
                    selected={draft.locale === loc}
                    disabled={busy}
                    onPress={() => {
                      setDraft((prev) => ({ ...prev, locale: loc }));
                      if (!profileMode) onLocaleChange?.(loc);
                    }}
                  />
                ))}
              </Setting>

              <Setting
                icon="scale"
                title={tOnboarding(activeLocale, 'onboarding.field.weightUnit')}
              >
                {weightUnitValues.map((unit) => (
                  <Choice
                    segmented
                    key={unit}
                    label={unit}
                    selected={draft.weightUnit === unit}
                    disabled={busy}
                    onPress={() => selectWeightUnit(unit)}
                  />
                ))}
              </Setting>

              <Setting
                icon="footprints"
                title={tOnboarding(
                  activeLocale,
                  'onboarding.field.distanceUnit',
                )}
              >
                {distanceUnitValues.map((unit) => (
                  <Choice
                    segmented
                    key={unit}
                    label={unit}
                    selected={draft.distanceUnit === unit}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, distanceUnit: unit }))
                    }
                  />
                ))}
              </Setting>

              <Setting
                icon="ruler"
                title={tOnboarding(
                  activeLocale,
                  'onboarding.field.measurementUnit',
                )}
              >
                {bodyMeasurementUnitValues.map((unit) => (
                  <Choice
                    segmented
                    key={unit}
                    label={unit}
                    selected={draft.measurementUnit === unit}
                    disabled={busy}
                    onPress={() => selectMeasurementUnit(unit)}
                  />
                ))}
              </Setting>
            </View>
          </>
        )}

        {/* Step 1: BODY METRICS */}
        {step === 1 && (
          <View style={styles.section}>
            {!localBirthDate && (
              <Text style={{ color: c.muted, fontSize: typography.caption }}>
                {tOnboarding(activeLocale, 'onboarding.optionalHint')}
              </Text>
            )}

            <EntryInput
              inputID="onboarding-birth-date"
              icon="calendar-days"
              label={tOnboarding(
                activeLocale,
                localBirthDate
                  ? 'onboarding.field.birthDateLocal'
                  : 'onboarding.field.birthDate',
              )}
              placeholder={tOnboarding(
                activeLocale,
                localBirthDate
                  ? 'onboarding.field.birthDateLocalPlaceholder'
                  : 'onboarding.field.birthDatePlaceholder',
              )}
              editable={!busy}
              keyboardType={localBirthDate ? 'number-pad' : 'default'}
              maxLength={localBirthDate ? 10 : undefined}
              value={
                localBirthDate
                  ? birthDateText(draft.birthDate, activeLocale)
                  : draft.birthDate
              }
              onChangeText={(text) =>
                setDraft((prev) => ({
                  ...prev,
                  birthDate: localBirthDate
                    ? readBirthDate(text, activeLocale)
                    : text,
                }))
              }
            />
            {!localBirthDate && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: c.text }]}>
                  {tMineral(activeLocale, 'mineral.onboarding.birthShortcuts')}
                </Text>
                <Row>
                  {BIRTH_YEAR_PRESETS.map((year) => {
                    const maxYear = resolveMaxBirthYear(nowDate);
                    const isSelected = draft.birthDate
                      .trim()
                      .startsWith(`${year}-`);
                    return (
                      <Choice
                        key={year}
                        testID={`onboarding-birth-preset-${year}`}
                        label={String(year)}
                        selected={isSelected}
                        disabled={busy}
                        onPress={() => {
                          setFieldErrors((prev) => ({
                            ...prev,
                            birthDate: undefined,
                          }));
                          setDraft((prev) => ({
                            ...prev,
                            birthDate: applyBirthYear(
                              prev.birthDate,
                              year,
                              maxYear,
                            ),
                          }));
                        }}
                      />
                    );
                  })}
                </Row>
                <Row>
                  {(
                    [
                      [-5, 'mineral.onboarding.yearMinus5', 'minus5'],
                      [-1, 'mineral.onboarding.yearMinus1', 'minus1'],
                      [1, 'mineral.onboarding.yearPlus1', 'plus1'],
                      [5, 'mineral.onboarding.yearPlus5', 'plus5'],
                    ] as const
                  ).map(([delta, labelKey, slug]) => {
                    const maxYear = resolveMaxBirthYear(nowDate);
                    return (
                      <Choice
                        key={slug}
                        testID={`onboarding-birth-step-${slug}`}
                        label={tMineral(activeLocale, labelKey)}
                        selected={false}
                        disabled={busy}
                        onPress={() => {
                          setFieldErrors((prev) => ({
                            ...prev,
                            birthDate: undefined,
                          }));
                          setDraft((prev) => ({
                            ...prev,
                            birthDate: stepBirthYear(
                              prev.birthDate,
                              delta,
                              maxYear,
                            ),
                          }));
                        }}
                      />
                    );
                  })}
                </Row>
              </View>
            )}
            <InlineError message={errorText('birthDate')} />

            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(activeLocale, 'onboarding.field.biologicalSex')}
              </Text>
              <Text style={{ color: c.muted, fontSize: typography.caption }}>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.biologicalSexHelp',
                )}
              </Text>
              <Row>
                {profileBiologicalSexValues.map((sex) => (
                  <Choice
                    key={sex}
                    label={tOnboarding(activeLocale, SEX_LABEL_KEYS[sex])}
                    selected={draft.biologicalSex === sex}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        biologicalSex:
                          prev.biologicalSex === sex ? undefined : sex,
                      }))
                    }
                  />
                ))}
              </Row>
            </View>

            <EntryInput
              label={tOnboarding(
                activeLocale,
                draft.measurementUnit === 'in'
                  ? 'onboarding.field.heightIn'
                  : 'onboarding.field.heightCm',
              )}
              inputID="onboarding-height"
              icon="ruler"
              editable={!busy}
              keyboardType="decimal-pad"
              value={draft.heightCmText}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, heightCmText: text }))
              }
            />
            <InlineError message={errorText('heightCm')} />

            <View style={styles.metrics}>
              <View style={styles.measurement}>
                <EntryInput
                  label={tOnboarding(
                    activeLocale,
                    draft.weightUnit === 'lb'
                      ? 'onboarding.field.weightLb'
                      : 'onboarding.field.weightKg',
                  )}
                  inputID="onboarding-weight"
                  icon="scale"
                  editable={!busy}
                  keyboardType="decimal-pad"
                  value={draft.weightKgText}
                  onChangeText={(text) =>
                    setDraft((prev) => ({ ...prev, weightKgText: text }))
                  }
                />
                <InlineError message={errorText('weightKg')} />
              </View>
              <View style={styles.measurement}>
                <EntryInput
                  label={tOnboarding(
                    activeLocale,
                    draft.weightUnit === 'lb'
                      ? 'onboarding.field.targetWeightLb'
                      : 'onboarding.field.targetWeightKg',
                  )}
                  inputID="onboarding-target-weight"
                  icon="target"
                  editable={!busy}
                  keyboardType="decimal-pad"
                  value={draft.targetWeightKgText}
                  onChangeText={(text) =>
                    setDraft((prev) => ({ ...prev, targetWeightKgText: text }))
                  }
                />
                <InlineError message={errorText('targetWeightKg')} />
              </View>
            </View>
          </View>
        )}

        {/* Step 2: GOALS & ACTIVITY */}
        {step === 2 && (
          <View style={profileMode ? styles.profileFields : styles.section}>
            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(activeLocale, 'onboarding.field.fitnessGoal')}
              </Text>
              {profileMode ? (
                <ProfileGoals
                  locale={activeLocale}
                  value={draft.fitnessGoal}
                  disabled={busy}
                  onSelect={selectGoal}
                />
              ) : (
                <View style={styles.goals}>
                  {fitnessGoalValues.map((goal) => (
                    <Choice
                      key={goal}
                      goal={goal}
                      testID={`onboarding-goal-${goal}`}
                      label={tOnboarding(activeLocale, GOAL_LABEL_KEYS[goal])}
                      selected={draft.fitnessGoal === goal}
                      disabled={busy}
                      onPress={() => selectGoal(goal)}
                    />
                  ))}
                </View>
              )}
              <InlineError message={errorText('fitnessGoal')} />
            </View>

            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(activeLocale, 'onboarding.field.activityLevel')}
              </Text>
              {profileMode ? (
                <ProfileActivity
                  locale={activeLocale}
                  value={draft.activityLevel}
                  disabled={busy}
                  onSelect={selectActivity}
                />
              ) : (
                <Row>
                  {activityLevelValues.map((level) => (
                    <Choice
                      key={level}
                      testID={`onboarding-activity-${level}`}
                      label={tOnboarding(
                        activeLocale,
                        ACTIVITY_LABEL_KEYS[level],
                      )}
                      selected={draft.activityLevel === level}
                      disabled={busy}
                      onPress={() => selectActivity(level)}
                    />
                  ))}
                </Row>
              )}
              <InlineError message={errorText('activityLevel')} />
            </View>
          </View>
        )}

        {/* Step 3: TRAINING PROFILE */}
        {step === 3 && (
          <View style={styles.section}>
            {!runningOnly && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: c.text }]}>
                  {tOnboarding(
                    activeLocale,
                    'onboarding.field.liftingExperience',
                  )}
                </Text>
                <Row>
                  {liftingExperienceValues.map((exp) => (
                    <Choice
                      key={exp}
                      testID={`onboarding-experience-${exp}`}
                      label={tOnboarding(
                        activeLocale,
                        EXPERIENCE_LABEL_KEYS[exp],
                      )}
                      selected={draft.liftingExperience === exp}
                      disabled={busy}
                      onPress={() => selectExperience(exp)}
                    />
                  ))}
                </Row>
                <InlineError message={errorText('liftingExperience')} />
              </View>
            )}

            <EntryInput
              label={tOnboarding(
                activeLocale,
                'onboarding.field.weeklySessions',
              )}
              inputID="onboarding-weekly-sessions"
              icon="calendar-days"
              trailing={
                <SessionCounter
                  locale={activeLocale}
                  disabled={busy}
                  text={draft.weeklySessionsText}
                  onChange={setWeeklySessions}
                />
              }
              editable={!busy}
              keyboardType="number-pad"
              value={draft.weeklySessionsText}
              onChangeText={setWeeklySessions}
            />
            <InlineError message={errorText('weeklySessions')} />

            {!runningOnly && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: c.text }]}>
                  {tOnboarding(
                    activeLocale,
                    firstRun
                      ? 'onboarding.field.optionalEquipment'
                      : 'onboarding.field.availableEquipment',
                  )}
                </Text>
                <Row>
                  {equipment.map((entry) => (
                    <Choice
                      multiple
                      key={entry.id}
                      label={taxonomyLabel(equipment, entry.id, activeLocale)}
                      selected={draft.availableEquipment.includes(entry.id)}
                      disabled={busy}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          availableEquipment: toggleListValue(
                            prev.availableEquipment,
                            entry.id,
                          ),
                        }))
                      }
                    />
                  ))}
                </Row>
                <InlineError message={errorText('availableEquipment')} />
              </View>
            )}
          </View>
        )}

        {/* Step 4: DIETARY & ALLERGENS */}
        {step === 4 && (
          <View style={styles.section}>
            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.dietaryPreferences',
                )}
              </Text>
              <Row>
                {DIETARY_PREFERENCE_PRESETS.map((diet) => (
                  <Choice
                    multiple
                    key={diet}
                    label={tOnboarding(activeLocale, DIET_LABEL_KEYS[diet])}
                    selected={draft.dietaryPreferences.includes(diet)}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        dietaryPreferences: toggleListValue(
                          prev.dietaryPreferences,
                          diet,
                        ),
                      }))
                    }
                  />
                ))}
              </Row>
              <InlineError message={errorText('dietaryPreferences')} />
            </View>

            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: c.text }]}>
                {tOnboarding(activeLocale, 'onboarding.field.allergens')}
              </Text>
              <Row>
                {ALLERGEN_PRESETS.map((allergen) => (
                  <Choice
                    multiple
                    key={allergen}
                    label={tOnboarding(
                      activeLocale,
                      ALLERGEN_LABEL_KEYS[allergen],
                    )}
                    selected={draft.allergens.includes(allergen)}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        allergens: toggleListValue(prev.allergens, allergen),
                      }))
                    }
                  />
                ))}
              </Row>
              <InlineError message={errorText('allergens')} />
            </View>
          </View>
        )}
      </>
    );
  }

  if (profileMode) {
    return (
      <>
        <View style={[styles.interests, panel(c)]}>
          <TrainingInterestPicker
            locale={(reviewSnapshot ?? draft).locale}
            value={draft.trainingInterest}
            disabled={busy || !!reviewSnapshot}
            onSelect={selectInterest}
          />
          {!reviewSnapshot && (
            <InlineError message={submitError ?? undefined} />
          )}
        </View>
        <SportsProfile
          draft={reviewSnapshot ?? draft}
          energy={energyPreview}
          onEdit={editStep}
        />
        {reviewSnapshot && (
          <Sheet
            visible
            keyboardAware
            fixedBody="fit"
            title={tOnboarding(
              activeLocale,
              step === 1
                ? 'onboarding.sport.measures'
                : step === 3
                  ? 'onboarding.sport.training'
                  : STEP_TITLE_KEYS[stepDef.id],
            )}
            onClose={handleBack}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.section}
            >
              {renderFields()}
            </ScrollView>
            <InlineError message={submitError ?? undefined} />
            <EntryButton
              testID="onboarding-next"
              title={tOnboarding(
                activeLocale,
                busy ? 'onboarding.saving' : 'onboarding.applyChanges',
              )}
              disabled={busy}
              onPress={handleNext}
              icon="check"
            />
          </Sheet>
        )}
      </>
    );
  }

  return (
    <View style={styles.container} testID={`onboarding-step-${step + 1}`}>
      <ProfileHeading
        step={step}
        running={runningOnly}
        firstRun={firstRun}
        optional={optionalStep}
        locale={activeLocale}
        title={tOnboarding(
          activeLocale,
          firstRun && step === 0
            ? 'onboarding.step.IDENTITY.setup'
            : STEP_TITLE_KEYS[stepDef.id],
        )}
        subtitle={tOnboarding(activeLocale, STEP_SUBTITLE_KEYS[stepDef.id])}
      />
      <View style={[styles.form, panel(c)]}>
        {renderFields()}
        {/* Step 5: REVIEW & ENERGY PREVIEW */}
        {step === 5 && (
          <View style={styles.review}>
            <ReviewGroup
              index={0}
              locale={activeLocale}
              title={tOnboarding(
                activeLocale,
                firstRun
                  ? 'onboarding.step.IDENTITY.setup'
                  : STEP_TITLE_KEYS[ONBOARDING_STEPS[0]!.id],
              )}
              disabled={busy}
              onEdit={() => editStep(0)}
            >
              <SummaryRow
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.trainingInterest',
                )}
                value={tOnboarding(
                  activeLocale,
                  `onboarding.interest.${draft.trainingInterest}`,
                )}
              />
              <SummaryRow
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.displayName',
                )}
                value={fullPatch.displayName ?? notProvided}
              />
              {(!firstRun || Boolean(fullPatch.username)) && (
                <SummaryRow
                  label={tOnboarding(activeLocale, 'onboarding.field.username')}
                  value={fullPatch.username ?? notProvided}
                />
              )}
              <SummaryRow
                label={tOnboarding(activeLocale, 'onboarding.review.units')}
                value={`${draft.weightUnit} · ${draft.distanceUnit} · ${draft.measurementUnit}`}
              />
            </ReviewGroup>
            <ReviewGroup
              index={1}
              locale={activeLocale}
              title={tOnboarding(
                activeLocale,
                STEP_TITLE_KEYS[ONBOARDING_STEPS[1]!.id],
              )}
              disabled={busy}
              onEdit={() => editStep(1)}
            >
              {!draft.birthDate &&
                !draft.biologicalSex &&
                !draft.heightCmText &&
                !draft.weightKgText &&
                !draft.targetWeightKgText && <Label muted>{notProvided}</Label>}
              {Boolean(draft.birthDate) && (
                <SummaryRow
                  label={tOnboarding(
                    activeLocale,
                    'onboarding.review.birthDate',
                  )}
                  value={birthDateText(draft.birthDate, activeLocale)}
                />
              )}
              {draft.biologicalSex && (
                <SummaryRow
                  label={tOnboarding(
                    activeLocale,
                    'onboarding.field.biologicalSex',
                  )}
                  value={tOnboarding(
                    activeLocale,
                    SEX_LABEL_KEYS[draft.biologicalSex],
                  )}
                />
              )}
              {draft.heightCmText.trim() !== '' && (
                <SummaryRow
                  label={tOnboarding(activeLocale, 'onboarding.review.height')}
                  value={`${draft.heightCmText} ${draft.measurementUnit}`}
                />
              )}
              {draft.weightKgText.trim() !== '' && (
                <View style={styles.group}>
                  <SummaryRow
                    label={tOnboarding(
                      activeLocale,
                      'onboarding.review.weight',
                    )}
                    value={`${draft.weightKgText} ${draft.weightUnit}`}
                  />
                  {firstRun && (
                    <Label muted>
                      {tOnboarding(
                        activeLocale,
                        'onboarding.review.startingWeight',
                      )}
                    </Label>
                  )}
                </View>
              )}
              {draft.targetWeightKgText.trim() !== '' && (
                <SummaryRow
                  label={tOnboarding(
                    activeLocale,
                    'onboarding.review.targetWeight',
                  )}
                  value={`${draft.targetWeightKgText} ${draft.weightUnit}`}
                />
              )}
            </ReviewGroup>
            <ReviewGroup
              index={2}
              locale={activeLocale}
              title={tOnboarding(
                activeLocale,
                STEP_TITLE_KEYS[ONBOARDING_STEPS[2]!.id],
              )}
              disabled={busy}
              onEdit={() => editStep(2)}
            >
              <SummaryRow
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.fitnessGoal',
                )}
                value={
                  draft.fitnessGoal
                    ? tOnboarding(
                        activeLocale,
                        GOAL_LABEL_KEYS[draft.fitnessGoal],
                      )
                    : notProvided
                }
              />
              <SummaryRow
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.activityLevel',
                )}
                value={
                  draft.activityLevel
                    ? tOnboarding(
                        activeLocale,
                        ACTIVITY_LABEL_KEYS[draft.activityLevel],
                      )
                    : notProvided
                }
              />
            </ReviewGroup>
            <ReviewGroup
              index={3}
              locale={activeLocale}
              title={tOnboarding(
                activeLocale,
                STEP_TITLE_KEYS[ONBOARDING_STEPS[3]!.id],
              )}
              disabled={busy}
              onEdit={() => editStep(3)}
            >
              {!runningOnly && (
                <SummaryRow
                  label={tOnboarding(
                    activeLocale,
                    'onboarding.field.liftingExperience',
                  )}
                  value={
                    draft.liftingExperience
                      ? tOnboarding(
                          activeLocale,
                          EXPERIENCE_LABEL_KEYS[draft.liftingExperience],
                        )
                      : notProvided
                  }
                />
              )}
              <SummaryRow
                label={tOnboarding(activeLocale, 'onboarding.review.frequency')}
                value={
                  fullPatch.weeklySessions !== undefined &&
                  fullPatch.weeklySessions !== null &&
                  Number.isInteger(fullPatch.weeklySessions)
                    ? tOnboarding(
                        activeLocale,
                        fullPatch.weeklySessions === 1
                          ? 'onboarding.review.oneSession'
                          : 'onboarding.review.sessionsPerWeek',
                        { count: fullPatch.weeklySessions },
                      )
                    : notProvided
                }
              />
              {!runningOnly && (
                <SummaryRow
                  label={tOnboarding(
                    activeLocale,
                    'onboarding.field.availableEquipment',
                  )}
                  value={
                    draft.availableEquipment.length > 0
                      ? draft.availableEquipment
                          .map((id) =>
                            taxonomyLabel(equipment, id, activeLocale),
                          )
                          .join(', ')
                      : notProvided
                  }
                />
              )}
            </ReviewGroup>
            <ReviewGroup
              index={4}
              locale={activeLocale}
              title={tOnboarding(
                activeLocale,
                STEP_TITLE_KEYS[ONBOARDING_STEPS[4]!.id],
              )}
              disabled={busy}
              onEdit={() => editStep(4)}
            >
              <SummaryRow
                label={tOnboarding(
                  activeLocale,
                  'onboarding.field.dietaryPreferences',
                )}
                value={
                  draft.dietaryPreferences.length > 0
                    ? draft.dietaryPreferences
                        .map((item) =>
                          item in DIET_LABEL_KEYS
                            ? tOnboarding(
                                activeLocale,
                                DIET_LABEL_KEYS[
                                  item as DietaryPreferencePreset
                                ],
                              )
                            : item,
                        )
                        .join(', ')
                    : notProvided
                }
              />
              <SummaryRow
                label={tOnboarding(activeLocale, 'onboarding.field.allergens')}
                value={
                  draft.allergens.length > 0
                    ? draft.allergens
                        .map((item) =>
                          item in ALLERGEN_LABEL_KEYS
                            ? tOnboarding(
                                activeLocale,
                                ALLERGEN_LABEL_KEYS[item as AllergenPreset],
                              )
                            : item,
                        )
                        .join(', ')
                    : notProvided
                }
              />
            </ReviewGroup>
            {/* Live Mifflin-St Jeor Preview Card */}
            <View
              style={[
                styles.energyCard,
                inset(c),
                { borderColor: c.accent + '44' },
              ]}
            >
              <View style={styles.energyHeader}>
                <View style={[iconTile(c, 34), { borderRadius: 10 }]}>
                  <Icon name="flame" size={17} color={c.accent} />
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: c.text,
                    fontSize: typography.body,
                    fontWeight: '800',
                  }}
                >
                  {tOnboarding(activeLocale, 'onboarding.review.energyTitle')}
                </Text>
              </View>

              {energyPreview ? (
                <View style={styles.group}>
                  <Text
                    style={{
                      color: c.accent,
                      fontSize: 32,
                      lineHeight: 38,
                      letterSpacing: -1.3,
                      fontWeight: '800',
                    }}
                  >
                    {tOnboarding(
                      activeLocale,
                      'onboarding.review.recommendedCalories',
                      { value: Math.round(energyPreview.recommendedCalories) },
                    )}
                  </Text>
                  <EnergyDetails
                    locale={activeLocale}
                    preview={energyPreview}
                  />
                  {firstRun && (
                    <>
                      <Pressable
                        testID="onboarding-apply-energy"
                        accessibilityRole="checkbox"
                        accessibilityLabel={tOnboarding(
                          activeLocale,
                          'onboarding.review.applyEnergy',
                        )}
                        accessibilityState={{
                          checked: applyEnergyGoal,
                          disabled: busy,
                        }}
                        disabled={busy}
                        onPress={() => setApplyEnergyGoal((value) => !value)}
                        style={[
                          styles.consent,
                          {
                            backgroundColor: applyEnergyGoal
                              ? c.selected
                              : c.surface,
                            borderColor: applyEnergyGoal ? c.accent : c.edge,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.checkbox,
                            {
                              borderColor: applyEnergyGoal ? c.accent : c.muted,
                              backgroundColor: applyEnergyGoal
                                ? c.accent
                                : 'transparent',
                            },
                          ]}
                        >
                          {applyEnergyGoal && (
                            <Icon name="check" size={14} color={c.accentText} />
                          )}
                        </View>
                        <Text
                          style={{
                            flex: 1,
                            color: c.text,
                            fontSize: 14,
                            lineHeight: 19,
                            fontWeight: '700',
                          }}
                        >
                          {tOnboarding(
                            activeLocale,
                            'onboarding.review.applyEnergy',
                          )}
                        </Text>
                      </Pressable>
                      <Label muted>
                        {tOnboarding(
                          activeLocale,
                          'onboarding.review.energyDetails',
                        )}
                      </Label>
                    </>
                  )}
                </View>
              ) : (
                <Text style={{ color: c.muted, fontSize: typography.caption }}>
                  {tOnboarding(
                    activeLocale,
                    firstRun
                      ? 'onboarding.review.energyUnavailable'
                      : 'onboarding.review.energySkipped',
                  )}
                </Text>
              )}
            </View>
          </View>
        )}

        <InlineError message={submitError ?? undefined} />
        {firstRun && Object.keys(activeErrors).length > 0 && (
          <InlineError
            message={tOnboarding(activeLocale, 'onboarding.error.checkAnswers')}
          />
        )}
      </View>

      {firstRun && cloudProfile && (step === 0 || step === 5) && (
        <View
          style={[
            styles.notice,
            inset(c),
            { borderColor: c.edge, borderWidth: 1 },
          ]}
        >
          <Icon name="lock" size={15} color={c.accent} />
          <Text
            style={{ flex: 1, color: c.muted, fontSize: 12, lineHeight: 17 }}
          >
            {tOnboarding(activeLocale, 'onboarding.cloudProfile')}
          </Text>
        </View>
      )}
      <View style={styles.footer}>
        {(step > 0 || reviewSnapshot) && (
          <Button
            testID="onboarding-back"
            title={tOnboarding(activeLocale, 'onboarding.back')}
            secondary
            disabled={busy}
            onPress={handleBack}
          />
        )}
        <View style={{ flexGrow: 1, flexBasis: 154 }}>
          {step < ONBOARDING_STEP_COUNT - 1 ? (
            <EntryButton
              testID="onboarding-next"
              title={tOnboarding(
                activeLocale,
                busy
                  ? 'onboarding.saving'
                  : reviewSnapshot
                    ? 'onboarding.applyChanges'
                    : 'onboarding.next',
              )}
              disabled={busy}
              onPress={handleNext}
              icon={reviewSnapshot ? 'check' : 'arrow-right'}
            />
          ) : (
            <EntryButton
              testID="onboarding-finish"
              title={tOnboarding(
                activeLocale,
                busy
                  ? 'onboarding.saving'
                  : firstRun
                    ? 'onboarding.start'
                    : 'onboarding.finish',
              )}
              disabled={busy}
              onPress={handleFinish}
              icon="check"
            />
          )}
        </View>
      </View>
      {!reviewSnapshot &&
        ((canSkipStep && step < 5) ||
          (!firstRun && !initialProfile?.onboardingCompleted)) && (
          <View style={styles.skip}>
            {canSkipStep && step < 5 && (
              <Button
                testID="onboarding-skip-step"
                title={tOnboarding(activeLocale, 'onboarding.skipStep')}
                secondary
                disabled={busy}
                onPress={handleSkipStep}
              />
            )}
            {!firstRun && !initialProfile?.onboardingCompleted && (
              <Button
                title={tOnboarding(activeLocale, 'onboarding.skipAll')}
                secondary
                disabled={busy}
                onPress={handleSkipAll}
              />
            )}
          </View>
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  interests: { gap: 10, padding: 16 },
  form: {
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  notice: {
    flexDirection: 'row',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  skip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  goals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'stretch',
  },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  measurement: { flexGrow: 1, flexBasis: 134, gap: 5 },
  settings: { gap: 8, paddingTop: 12, borderTopWidth: 1 },
  review: { gap: 10 },
  groupTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  consent: {
    flexDirection: 'row',
    minHeight: 50,
    gap: 10,
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    gap: spacing.md,
  },
  section: { gap: 14 },
  profileFields: { gap: 20, paddingTop: 2, paddingBottom: 6 },
  group: { gap: 9 },
  energyCard: {
    padding: 15,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 10,
  },
  energyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
