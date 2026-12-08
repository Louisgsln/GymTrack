import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tMineral } from '../../i18n/mineralCopy';
import { tOnboarding, type OnboardingMessageKey } from '../../i18n/onboarding';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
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
  validateOnboardingStep,
  validateProfilePatch,
  type AllergenPreset,
  type DietaryPreferencePreset,
  type OnboardingFieldErrorCode,
  type OnboardingFieldErrors,
  type OnboardingProfilePatch,
  type OnboardingStepId,
  type OnboardingStepIndex,
} from './model';

export interface OnboardingFlowProps {
  initialProfile?: Partial<UserProfile> | null;
  initialStep?: OnboardingStepIndex;
  locale?: 'fr' | 'en';
  nowDate?: string;
  onSaveStep?: (
    step: OnboardingStepIndex,
    patch: OnboardingProfilePatch,
  ) => Promise<void> | void;
  onComplete?: (draft: OnboardingProfilePatch) => Promise<void> | void;
  onSkipAll?: () => Promise<void> | void;
  onLocaleChange?: (locale: 'fr' | 'en') => void;
  onWeightUnitChange?: (unit: (typeof weightUnitValues)[number]) => void;
}

interface WizardDraftState {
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
  INVALID_DISPLAY_NAME: 'onboarding.error.INVALID_DISPLAY_NAME',
  INVALID_USERNAME: 'onboarding.error.INVALID_USERNAME',
  INVALID_AVATAR_URL: 'onboarding.error.INVALID_AVATAR_URL',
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
      if (state.liftingExperience) {
        patch.liftingExperience = state.liftingExperience;
      }
      const weeklySessions = parseOptionalNumber(state.weeklySessionsText);
      if (weeklySessions !== undefined) patch.weeklySessions = weeklySessions;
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

function Chip({
  label,
  selected,
  disabled,
  testID,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.accent : c.raised,
          borderColor: selected ? c.accent : c.border,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: selected ? c.accentText : c.text,
          fontSize: typography.caption,
          fontWeight: selected ? '700' : '500',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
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

function SummaryRow({ label, value }: { label: string; value: string }) {
  const c = useTheme();
  return (
    <View style={styles.summaryRow}>
      <Text style={{ color: c.muted, fontSize: typography.caption }}>
        {label}
      </Text>
      <Text
        style={{
          color: c.text,
          fontSize: typography.body,
          fontWeight: '600',
        }}
      >
        {value}
      </Text>
    </View>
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
  locale = 'fr',
  nowDate,
  onSaveStep,
  onComplete,
  onSkipAll,
  onLocaleChange,
  onWeightUnitChange,
}: OnboardingFlowProps) {
  const c = useTheme();
  const [step, setStep] = useState<OnboardingStepIndex>(() =>
    initialStep !== undefined
      ? clampOnboardingStepIndex(initialStep)
      : clampOnboardingStepIndex(initialProfile?.onboardingStep),
  );
  const [draft, setDraft] = useState<WizardDraftState>(() => {
    const initialWeightUnit =
      initialProfile?.weightUnit ?? usePreferences.getState().weightUnit;
    const initialMeasurementUnit = initialProfile?.measurementUnit ?? 'cm';
    return {
      displayName: initialProfile?.displayName ?? '',
      username: initialProfile?.username ?? '',
      locale: initialProfile?.locale ?? locale,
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
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const activeLocale = draft.locale;
  const stepDef = ONBOARDING_STEPS[step]!;

  const fullPatch = useMemo(() => buildFullPatch(draft), [draft]);
  const energyPreview = useMemo(
    () => buildEnergyGoalPreviewFromProfile(fullPatch, nowDate),
    [fullPatch, nowDate],
  );

  const errorText = (
    field: keyof OnboardingFieldErrors,
  ): string | undefined => {
    const code = fieldErrors[field];
    if (!code) return undefined;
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

  const handleBack = () => {
    if (busyRef.current || step === 0) return;
    setFieldErrors({});
    setSubmitError(null);
    setStep((prev) => clampOnboardingStepIndex(prev - 1));
  };

  useEffect(() => {
    if (step === 0 || typeof BackHandler?.addEventListener !== 'function') {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busyRef.current) return true;
      setFieldErrors({});
      setSubmitError(null);
      setStep((prev) => clampOnboardingStepIndex(prev - 1));
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const handleNext = () => {
    if (busyRef.current || step >= ONBOARDING_STEP_COUNT - 1) return;
    const patch = buildStepPatch(step, draft);
    const validation = validateOnboardingStep(step, patch, { nowDate });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }
    setFieldErrors({});
    void runGuarded(async () => {
      await onSaveStep?.(step, patch);
      setStep((prev) => clampOnboardingStepIndex(prev + 1));
    });
  };

  const handleSkipStep = () => {
    if (busyRef.current || step >= ONBOARDING_STEP_COUNT - 1) return;
    setFieldErrors({});
    void runGuarded(async () => {
      await onSaveStep?.(step, {});
      setStep((prev) => clampOnboardingStepIndex(prev + 1));
    });
  };

  const handleSkipAll = () => {
    if (busyRef.current) return;
    setFieldErrors({});
    void runGuarded(async () => {
      await onSkipAll?.();
    });
  };

  const handleFinish = () => {
    if (busyRef.current) return;
    const patch = buildFullPatch(draft);
    const validation = validateProfilePatch(patch, { nowDate });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }
    setFieldErrors({});
    void runGuarded(async () => {
      await onComplete?.(patch);
    });
  };

  const notProvided = tOnboarding(
    activeLocale,
    'onboarding.review.notProvided',
  );

  return (
    <View style={styles.container}>
      {/* Header & Step Progress Indicator */}
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Label large>{tOnboarding(activeLocale, 'onboarding.title')}</Label>
            <Text style={{ color: c.muted, fontSize: typography.caption }}>
              {tOnboarding(activeLocale, 'onboarding.stepProgress', {
                current: step + 1,
                total: ONBOARDING_STEP_COUNT,
              })}
            </Text>
          </View>
          <View
            style={[
              styles.stepBadge,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Text
              style={{
                color: c.text,
                fontSize: typography.caption,
                fontWeight: '700',
              }}
            >
              {tOnboarding(activeLocale, 'onboarding.stepBadge', {
                current: step + 1,
                total: ONBOARDING_STEP_COUNT,
              })}
            </Text>
          </View>
        </View>

        <View
          style={[styles.progressTrack, { backgroundColor: c.raised }]}
          accessibilityLabel={tOnboarding(
            activeLocale,
            'onboarding.stepProgress',
            {
              current: step + 1,
              total: ONBOARDING_STEP_COUNT,
            },
          )}
        >
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: c.accent,
                width: `${((step + 1) / ONBOARDING_STEP_COUNT) * 100}%`,
              },
            ]}
          />
        </View>

        <Row>
          <Text
            style={{
              color: c.muted,
              fontSize: typography.caption,
              flex: 1,
            }}
          >
            {tOnboarding(activeLocale, 'onboarding.subtitle')}
          </Text>
          <Button
            title={tOnboarding(activeLocale, 'onboarding.skipAll')}
            secondary
            disabled={busy}
            onPress={handleSkipAll}
          />
        </Row>
      </Card>

      {/* Active Step Card */}
      <Card>
        <Text
          style={{
            color: c.text,
            fontSize: typography.heading,
            fontWeight: '700',
          }}
        >
          {tOnboarding(activeLocale, STEP_TITLE_KEYS[stepDef.id])}
        </Text>
        <Label muted>
          {tOnboarding(activeLocale, STEP_SUBTITLE_KEYS[stepDef.id])}
        </Label>

        {/* Step 0: IDENTITY & UNITS */}
        {step === 0 && (
          <View style={styles.section}>
            <Field
              label={tOnboarding(activeLocale, 'onboarding.field.displayName')}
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

            <Field
              label={tOnboarding(activeLocale, 'onboarding.field.username')}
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
            <Text style={{ color: c.muted, fontSize: typography.caption }}>
              {tOnboarding(activeLocale, 'onboarding.field.usernameHelp')}
            </Text>
            <InlineError message={errorText('username')} />

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.locale')}
              </Label>
              <Row>
                {profileLocaleValues.map((loc) => (
                  <Chip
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
                      onLocaleChange?.(loc);
                    }}
                  />
                ))}
              </Row>
            </View>

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.weightUnit')}
              </Label>
              <Row>
                {weightUnitValues.map((unit) => (
                  <Chip
                    key={unit}
                    label={unit}
                    selected={draft.weightUnit === unit}
                    disabled={busy}
                    onPress={() => {
                      setDraft((prev) => {
                        if (prev.weightUnit === unit) return prev;
                        const factor =
                          unit === 'lb' ? LB_PER_KG : 1 / LB_PER_KG;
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
                      const currentPrefs = usePreferences.getState();
                      if (currentPrefs.weightUnit !== unit) {
                        usePreferences.setState({
                          ...currentPrefs,
                          weightUnit: unit,
                        });
                      }
                      onWeightUnitChange?.(unit);
                    }}
                  />
                ))}
              </Row>
            </View>

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.distanceUnit')}
              </Label>
              <Row>
                {distanceUnitValues.map((unit) => (
                  <Chip
                    key={unit}
                    label={unit}
                    selected={draft.distanceUnit === unit}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, distanceUnit: unit }))
                    }
                  />
                ))}
              </Row>
            </View>

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.measurementUnit')}
              </Label>
              <Row>
                {bodyMeasurementUnitValues.map((unit) => (
                  <Chip
                    key={unit}
                    label={unit}
                    selected={draft.measurementUnit === unit}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => {
                        if (prev.measurementUnit === unit) return prev;
                        const factor =
                          unit === 'in' ? 1 / CM_PER_INCH : CM_PER_INCH;
                        return {
                          ...prev,
                          measurementUnit: unit,
                          heightCmText: convertNumericText(
                            prev.heightCmText,
                            (value) => value * factor,
                          ),
                        };
                      })
                    }
                  />
                ))}
              </Row>
            </View>
          </View>
        )}

        {/* Step 1: BODY METRICS */}
        {step === 1 && (
          <View style={styles.section}>
            <Text style={{ color: c.muted, fontSize: typography.caption }}>
              {tOnboarding(activeLocale, 'onboarding.optionalHint')}
            </Text>

            <Field
              label={tOnboarding(activeLocale, 'onboarding.field.birthDate')}
              placeholder={tOnboarding(
                activeLocale,
                'onboarding.field.birthDatePlaceholder',
              )}
              value={draft.birthDate}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, birthDate: text }))
              }
            />
            <View style={styles.group}>
              <Label muted>
                {tMineral(activeLocale, 'mineral.onboarding.birthShortcuts')}
              </Label>
              <Row>
                {BIRTH_YEAR_PRESETS.map((year) => {
                  const maxYear = resolveMaxBirthYear(nowDate);
                  const isSelected = draft.birthDate
                    .trim()
                    .startsWith(`${year}-`);
                  return (
                    <Chip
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
                    <Chip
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
            <InlineError message={errorText('birthDate')} />

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.biologicalSex')}
              </Label>
              <Text style={{ color: c.muted, fontSize: typography.caption }}>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.biologicalSexHelp',
                )}
              </Text>
              <Row>
                {profileBiologicalSexValues.map((sex) => (
                  <Chip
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

            <Field
              label={tOnboarding(
                activeLocale,
                draft.measurementUnit === 'in'
                  ? 'onboarding.field.heightIn'
                  : 'onboarding.field.heightCm',
              )}
              keyboardType="numeric"
              value={draft.heightCmText}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, heightCmText: text }))
              }
            />
            <InlineError message={errorText('heightCm')} />

            <Field
              label={tOnboarding(
                activeLocale,
                draft.weightUnit === 'lb'
                  ? 'onboarding.field.weightLb'
                  : 'onboarding.field.weightKg',
              )}
              keyboardType="numeric"
              value={draft.weightKgText}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, weightKgText: text }))
              }
            />
            <InlineError message={errorText('weightKg')} />

            <Field
              label={tOnboarding(
                activeLocale,
                draft.weightUnit === 'lb'
                  ? 'onboarding.field.targetWeightLb'
                  : 'onboarding.field.targetWeightKg',
              )}
              keyboardType="numeric"
              value={draft.targetWeightKgText}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, targetWeightKgText: text }))
              }
            />
            <InlineError message={errorText('targetWeightKg')} />
          </View>
        )}

        {/* Step 2: GOALS & ACTIVITY */}
        {step === 2 && (
          <View style={styles.section}>
            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.fitnessGoal')}
              </Label>
              <Row>
                {fitnessGoalValues.map((goal) => (
                  <Chip
                    key={goal}
                    label={tOnboarding(activeLocale, GOAL_LABEL_KEYS[goal])}
                    selected={draft.fitnessGoal === goal}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        fitnessGoal:
                          prev.fitnessGoal === goal ? undefined : goal,
                      }))
                    }
                  />
                ))}
              </Row>
              <InlineError message={errorText('fitnessGoal')} />
            </View>

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.activityLevel')}
              </Label>
              <Row>
                {activityLevelValues.map((level) => (
                  <Chip
                    key={level}
                    label={tOnboarding(
                      activeLocale,
                      ACTIVITY_LABEL_KEYS[level],
                    )}
                    selected={draft.activityLevel === level}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        activityLevel:
                          prev.activityLevel === level ? undefined : level,
                      }))
                    }
                  />
                ))}
              </Row>
              <InlineError message={errorText('activityLevel')} />
            </View>
          </View>
        )}

        {/* Step 3: TRAINING PROFILE */}
        {step === 3 && (
          <View style={styles.section}>
            <View style={styles.group}>
              <Label muted>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.liftingExperience',
                )}
              </Label>
              <Row>
                {liftingExperienceValues.map((exp) => (
                  <Chip
                    key={exp}
                    label={tOnboarding(
                      activeLocale,
                      EXPERIENCE_LABEL_KEYS[exp],
                    )}
                    selected={draft.liftingExperience === exp}
                    disabled={busy}
                    onPress={() =>
                      setDraft((prev) => ({
                        ...prev,
                        liftingExperience:
                          prev.liftingExperience === exp ? undefined : exp,
                      }))
                    }
                  />
                ))}
              </Row>
              <InlineError message={errorText('liftingExperience')} />
            </View>

            <Field
              label={tOnboarding(
                activeLocale,
                'onboarding.field.weeklySessions',
              )}
              keyboardType="numeric"
              value={draft.weeklySessionsText}
              onChangeText={(text) =>
                setDraft((prev) => ({ ...prev, weeklySessionsText: text }))
              }
            />
            <InlineError message={errorText('weeklySessions')} />

            <View style={styles.group}>
              <Label muted>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.availableEquipment',
                )}
              </Label>
              <Row>
                {equipment.map((entry) => (
                  <Chip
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
          </View>
        )}

        {/* Step 4: DIETARY & ALLERGENS */}
        {step === 4 && (
          <View style={styles.section}>
            <View style={styles.group}>
              <Label muted>
                {tOnboarding(
                  activeLocale,
                  'onboarding.field.dietaryPreferences',
                )}
              </Label>
              <Row>
                {DIETARY_PREFERENCE_PRESETS.map((diet) => (
                  <Chip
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
              <Label muted>
                {tOnboarding(activeLocale, 'onboarding.field.allergens')}
              </Label>
              <Row>
                {ALLERGEN_PRESETS.map((allergen) => (
                  <Chip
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

        {/* Step 5: REVIEW & ENERGY PREVIEW */}
        {step === 5 && (
          <View style={styles.section}>
            <Text
              style={{
                color: c.text,
                fontSize: typography.body,
                fontWeight: '700',
              }}
            >
              {tOnboarding(activeLocale, 'onboarding.review.summaryTitle')}
            </Text>

            <SummaryRow
              label={tOnboarding(activeLocale, 'onboarding.field.displayName')}
              value={fullPatch.displayName ?? notProvided}
            />
            <SummaryRow
              label={tOnboarding(activeLocale, 'onboarding.field.username')}
              value={fullPatch.username ?? notProvided}
            />
            <SummaryRow
              label={tOnboarding(activeLocale, 'onboarding.field.weightUnit')}
              value={`${draft.weightUnit} · ${draft.distanceUnit} · ${draft.measurementUnit}`}
            />
            <SummaryRow
              label={tOnboarding(activeLocale, 'onboarding.field.fitnessGoal')}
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
            <SummaryRow
              label={tOnboarding(
                activeLocale,
                'onboarding.field.weeklySessions',
              )}
              value={
                fullPatch.weeklySessions !== undefined &&
                fullPatch.weeklySessions !== null &&
                Number.isInteger(fullPatch.weeklySessions)
                  ? tOnboarding(
                      activeLocale,
                      'onboarding.review.sessionsPerWeek',
                      { count: fullPatch.weeklySessions },
                    )
                  : notProvided
              }
            />
            <SummaryRow
              label={tOnboarding(
                activeLocale,
                'onboarding.field.availableEquipment',
              )}
              value={
                draft.availableEquipment.length > 0
                  ? draft.availableEquipment
                      .map((id) => taxonomyLabel(equipment, id, activeLocale))
                      .join(', ')
                  : notProvided
              }
            />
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
                              DIET_LABEL_KEYS[item as DietaryPreferencePreset],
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

            {/* Live Mifflin-St Jeor Preview Card */}
            <View
              style={[
                styles.energyCard,
                { backgroundColor: c.raised, borderColor: c.border },
              ]}
            >
              <Text
                style={{
                  color: c.text,
                  fontSize: typography.body,
                  fontWeight: '700',
                }}
              >
                {tOnboarding(activeLocale, 'onboarding.review.energyTitle')}
              </Text>

              {energyPreview ? (
                <View style={styles.group}>
                  <Text
                    style={{ color: c.muted, fontSize: typography.caption }}
                  >
                    {tOnboarding(
                      activeLocale,
                      'onboarding.review.energyFormula',
                    )}
                  </Text>
                  <Text style={{ color: c.text, fontSize: typography.body }}>
                    {tOnboarding(activeLocale, 'onboarding.review.bmr', {
                      value: Math.round(energyPreview.bmr),
                    })}
                  </Text>
                  <Text style={{ color: c.text, fontSize: typography.body }}>
                    {tOnboarding(activeLocale, 'onboarding.review.tdee', {
                      value: Math.round(energyPreview.tdee),
                    })}
                  </Text>
                  <Text
                    style={{
                      color: c.text,
                      fontSize: typography.body,
                      fontWeight: '700',
                    }}
                  >
                    {tOnboarding(
                      activeLocale,
                      'onboarding.review.recommendedCalories',
                      { value: Math.round(energyPreview.recommendedCalories) },
                    )}
                  </Text>
                  {energyPreview.dailyAdjustmentKcal !== 0 && (
                    <Text
                      style={{ color: c.muted, fontSize: typography.caption }}
                    >
                      {tOnboarding(
                        activeLocale,
                        'onboarding.review.dailyAdjustment',
                        {
                          value: `${energyPreview.dailyAdjustmentKcal > 0 ? '+' : ''}${Math.round(energyPreview.dailyAdjustmentKcal)}`,
                        },
                      )}
                    </Text>
                  )}
                  {energyPreview.clampedToFloor && (
                    <Text
                      style={{ color: c.muted, fontSize: typography.caption }}
                    >
                      {tOnboarding(
                        activeLocale,
                        'onboarding.review.floorNotice',
                      )}
                    </Text>
                  )}
                  <Text
                    style={{ color: c.muted, fontSize: typography.caption }}
                  >
                    {tOnboarding(
                      activeLocale,
                      'onboarding.review.nonMedicalDisclaimer',
                    )}
                  </Text>
                </View>
              ) : (
                <Text style={{ color: c.muted, fontSize: typography.caption }}>
                  {tOnboarding(activeLocale, 'onboarding.review.energySkipped')}
                </Text>
              )}
            </View>
          </View>
        )}

        <InlineError message={submitError ?? undefined} />
      </Card>

      {/* Navigation Footer */}
      <Row>
        {step > 0 && (
          <Button
            title={tOnboarding(activeLocale, 'onboarding.back')}
            secondary
            disabled={busy}
            onPress={handleBack}
          />
        )}
        {step < ONBOARDING_STEP_COUNT - 1 ? (
          <>
            <Button
              title={tOnboarding(activeLocale, 'onboarding.skipStep')}
              secondary
              disabled={busy}
              onPress={handleSkipStep}
            />
            <Button
              title={
                busy
                  ? tOnboarding(activeLocale, 'onboarding.saving')
                  : tOnboarding(activeLocale, 'onboarding.next')
              }
              disabled={busy}
              onPress={handleNext}
            />
          </>
        ) : (
          <Button
            title={
              busy
                ? tOnboarding(activeLocale, 'onboarding.saving')
                : tOnboarding(activeLocale, 'onboarding.finish')
            }
            disabled={busy}
            onPress={handleFinish}
          />
        )}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  stepBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  section: {
    gap: spacing.md,
  },
  group: {
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: 'center',
  },
  summaryRow: {
    gap: 2,
  },
  energyCard: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
  },
});
