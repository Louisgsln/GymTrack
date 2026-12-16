import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tNutritionGoals,
  type NutritionGoalsKey,
} from '../../i18n/nutritionGoals';
import { tNutrition } from '../../i18n/nutritionCore';
import type { SaveNutritionGoalInput } from '../../services/nutritionGoals';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  biologicalSexValues,
  carbDisplayModes,
  energyGoalTypes,
  exerciseCalorieModes,
  netCarbsRegions,
  nutritionDashboardModes,
  nutritionGoalModes,
  type BiologicalSex,
  type CarbDisplayMode,
  type EnergyGoalType,
  type EnergyProfile,
  type ExerciseCalorieMode,
  type NetCarbsRegion,
  type NutritionDashboardMode,
  type NutritionGoal,
  type NutritionGoalMode,
} from '../../types/nutritionAdvanced';
import {
  calculateEnergyGoal,
  CARBS_KCAL_PER_GRAM,
  DEFAULT_EXERCISE_CALORIE_PERCENT,
  FAT_KCAL_PER_GRAM,
  MACRO_PERCENTAGE_TOLERANCE,
  macrosFromPercentages,
  percentagesFromMacros,
  PROTEIN_KCAL_PER_GRAM,
  type EnergyGoalResult,
} from './goals';

export interface GoalSettingsProps {
  initialGoal?: NutritionGoal | null;
  locale?: 'fr' | 'en';
  onSave: (input: SaveNutritionGoalInput) => Promise<void> | void;
  onCancel?: () => void;
}

const ACTIVITY_PRESETS = [
  { value: 1.2, key: 'nutritionGoals.activity.sedentary' as const },
  { value: 1.375, key: 'nutritionGoals.activity.light' as const },
  { value: 1.55, key: 'nutritionGoals.activity.moderate' as const },
  { value: 1.725, key: 'nutritionGoals.activity.active' as const },
  { value: 1.9, key: 'nutritionGoals.activity.veryActive' as const },
];

function parseNonNegative(raw: string): { valid: boolean; value?: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: undefined };
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return { valid: false };
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false };
  return { valid: true, value: parsed };
}

function parsePositive(raw: string): { valid: boolean; value?: number } {
  const parsed = parseNonNegative(raw);
  if (!parsed.valid) return { valid: false };
  if (parsed.value === undefined || parsed.value <= 0) return { valid: false };
  return parsed;
}

function parseSigned(raw: string): { valid: boolean; value?: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: undefined };
  if (!/^[+-]?\d+([.,]\d+)?$/.test(trimmed)) return { valid: false };
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed)) return { valid: false };
  return { valid: true, value: parsed };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function GoalSettings({
  initialGoal,
  locale = 'fr',
  onSave,
  onCancel,
}: GoalSettingsProps) {
  const c = useTheme();
  const t = (
    key: NutritionGoalsKey,
    params?: Record<string, string | number>,
  ) => tNutritionGoals(locale, key, params);

  const initialPercentages = useMemo(() => {
    if (
      initialGoal?.proteinPct !== undefined &&
      initialGoal.carbsPct !== undefined &&
      initialGoal.fatPct !== undefined
    ) {
      return {
        proteinPct: initialGoal.proteinPct,
        carbsPct: initialGoal.carbsPct,
        fatPct: initialGoal.fatPct,
      };
    }
    if (initialGoal) {
      const derived = percentagesFromMacros({
        proteinG: initialGoal.proteinG,
        carbsG: initialGoal.carbsG,
        fatG: initialGoal.fatG,
      });
      if (derived.proteinPct + derived.carbsPct + derived.fatPct > 0) {
        return derived;
      }
    }
    return { proteinPct: 30, carbsPct: 40, fatPct: 30 };
  }, [initialGoal]);

  const [mode, setMode] = useState<NutritionGoalMode>(
    initialGoal?.mode ?? 'GRAMS',
  );
  const [targetCalories, setTargetCalories] = useState(
    String(initialGoal?.targetCalories ?? 2400),
  );
  const [proteinG, setProteinG] = useState(
    String(initialGoal?.proteinG ?? 180),
  );
  const [carbsG, setCarbsG] = useState(String(initialGoal?.carbsG ?? 240));
  const [fatG, setFatG] = useState(String(initialGoal?.fatG ?? 80));

  const [proteinPct, setProteinPct] = useState(
    String(initialPercentages.proteinPct),
  );
  const [carbsPct, setCarbsPct] = useState(String(initialPercentages.carbsPct));
  const [fatPct, setFatPct] = useState(String(initialPercentages.fatPct));

  const [fiberG, setFiberG] = useState(
    initialGoal?.fiberG !== undefined ? String(initialGoal.fiberG) : '',
  );
  const [sodiumMg, setSodiumMg] = useState(
    initialGoal?.sodiumMg !== undefined ? String(initialGoal.sodiumMg) : '',
  );

  // Calculator panel state (§88)
  const [showCalculator, setShowCalculator] = useState(false);
  const [sex, setSex] = useState<BiologicalSex>(
    initialGoal?.energyProfile?.sex ?? 'UNSPECIFIED',
  );
  const [ageYears, setAgeYears] = useState(
    initialGoal?.energyProfile?.ageYears !== undefined
      ? String(initialGoal.energyProfile.ageYears)
      : '30',
  );
  const [heightCm, setHeightCm] = useState(
    initialGoal?.energyProfile?.heightCm !== undefined
      ? String(initialGoal.energyProfile.heightCm)
      : '175',
  );
  const [weightKg, setWeightKg] = useState(
    initialGoal?.energyProfile?.weightKg !== undefined
      ? String(initialGoal.energyProfile.weightKg)
      : '75',
  );
  const [activityFactor, setActivityFactor] = useState<number>(
    initialGoal?.energyProfile?.activityFactor ?? 1.55,
  );
  const [goalType, setGoalType] = useState<EnergyGoalType>(
    initialGoal?.energyProfile?.goalType ?? 'MAINTAIN',
  );
  const [weeklyRateKg, setWeeklyRateKg] = useState(
    initialGoal?.energyProfile?.weeklyRateKg !== undefined
      ? String(initialGoal.energyProfile.weeklyRateKg)
      : '0.5',
  );
  const [customBmrOverride, setCustomBmrOverride] = useState(
    initialGoal?.energyProfile?.customBmrOverride !== undefined
      ? String(initialGoal.energyProfile.customBmrOverride)
      : '',
  );
  const [customTdeeOverride, setCustomTdeeOverride] = useState(
    initialGoal?.energyProfile?.customTdeeOverride !== undefined
      ? String(initialGoal.energyProfile.customTdeeOverride)
      : '',
  );
  const [appliedEnergyProfile, setAppliedEnergyProfile] = useState<
    EnergyProfile | undefined
  >(initialGoal?.energyProfile);

  // Training / rest day deltas (§85–§86)
  const [trainingDayCaloriesDelta, setTrainingDayCaloriesDelta] = useState(
    initialGoal?.trainingDayCaloriesDelta !== undefined
      ? String(initialGoal.trainingDayCaloriesDelta)
      : '',
  );
  const [trainingDayCarbsDeltaG, setTrainingDayCarbsDeltaG] = useState(
    initialGoal?.trainingDayCarbsDeltaG !== undefined
      ? String(initialGoal.trainingDayCarbsDeltaG)
      : '',
  );
  const [trainingDayProteinDeltaG, setTrainingDayProteinDeltaG] = useState(
    initialGoal?.trainingDayProteinDeltaG !== undefined
      ? String(initialGoal.trainingDayProteinDeltaG)
      : '',
  );
  const [restDayCaloriesDelta, setRestDayCaloriesDelta] = useState(
    initialGoal?.restDayCaloriesDelta !== undefined
      ? String(initialGoal.restDayCaloriesDelta)
      : '',
  );
  const [restDayCarbsDeltaG, setRestDayCarbsDeltaG] = useState(
    initialGoal?.restDayCarbsDeltaG !== undefined
      ? String(initialGoal.restDayCarbsDeltaG)
      : '',
  );

  // Exercise calorie setting (§89)
  const [exerciseCalorieMode, setExerciseCalorieMode] =
    useState<ExerciseCalorieMode>(initialGoal?.exerciseCalorieMode ?? 'OFF');
  const [exerciseCaloriePercent, setExerciseCaloriePercent] = useState(
    String(
      initialGoal?.exerciseCaloriePercent ?? DEFAULT_EXERCISE_CALORIE_PERCENT,
    ),
  );

  // Net carbs & dashboard mode (§91–§92)
  const [carbDisplayMode, setCarbDisplayMode] = useState<CarbDisplayMode>(
    initialGoal?.carbDisplayMode ?? 'TOTAL_CARBS',
  );
  const [netCarbsRegion, setNetCarbsRegion] = useState<NetCarbsRegion>(
    initialGoal?.netCarbsRegion ?? 'EU',
  );
  const [dashboardMode, setDashboardMode] = useState<NutritionDashboardMode>(
    initialGoal?.dashboardMode ?? 'MACROS',
  );

  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const livePercentageState = useMemo(() => {
    const p = parseNonNegative(proteinPct);
    const cVal = parseNonNegative(carbsPct);
    const f = parseNonNegative(fatPct);
    const cal = parsePositive(targetCalories);
    if (
      !p.valid ||
      !cVal.valid ||
      !f.valid ||
      p.value === undefined ||
      cVal.value === undefined ||
      f.value === undefined
    ) {
      return { valid: false as const, sum: null, macros: null };
    }
    const sum = round2(p.value + cVal.value + f.value);
    const sumValid =
      p.value <= 100 &&
      cVal.value <= 100 &&
      f.value <= 100 &&
      Math.abs(sum - 100) <= MACRO_PERCENTAGE_TOLERANCE + 1e-9;
    if (!sumValid) {
      return { valid: false as const, sum, macros: null };
    }
    const macros =
      cal.valid && cal.value !== undefined
        ? macrosFromPercentages(cal.value, {
            proteinPct: p.value,
            carbsPct: cVal.value,
            fatPct: f.value,
          })
        : null;
    return { valid: true as const, sum, macros };
  }, [proteinPct, carbsPct, fatPct, targetCalories]);

  const liveGramsPreview = useMemo(() => {
    const p = parseNonNegative(proteinG);
    const cVal = parseNonNegative(carbsG);
    const f = parseNonNegative(fatG);
    if (
      !p.valid ||
      !cVal.valid ||
      !f.valid ||
      p.value === undefined ||
      cVal.value === undefined ||
      f.value === undefined
    ) {
      return null;
    }
    const pct = percentagesFromMacros({
      proteinG: p.value,
      carbsG: cVal.value,
      fatG: f.value,
    });
    const kcal = round2(
      p.value * PROTEIN_KCAL_PER_GRAM +
        cVal.value * CARBS_KCAL_PER_GRAM +
        f.value * FAT_KCAL_PER_GRAM,
    );
    return { ...pct, kcal };
  }, [proteinG, carbsG, fatG]);

  const currentCalculatorProfile = useMemo<EnergyProfile | null>(() => {
    const age = parsePositive(ageYears);
    const height = parsePositive(heightCm);
    const weight = parsePositive(weightKg);
    const rate = parseNonNegative(weeklyRateKg);
    const bmrOverride = parsePositive(customBmrOverride);
    const tdeeOverride = parsePositive(customTdeeOverride);

    if (
      (customBmrOverride.trim() && !bmrOverride.valid) ||
      (customTdeeOverride.trim() && !tdeeOverride.valid) ||
      (weeklyRateKg.trim() && !rate.valid)
    ) {
      return null;
    }

    const profile: EnergyProfile = {
      sex,
      ...(age.valid && age.value !== undefined ? { ageYears: age.value } : {}),
      ...(height.valid && height.value !== undefined
        ? { heightCm: height.value }
        : {}),
      ...(weight.valid && weight.value !== undefined
        ? { weightKg: weight.value }
        : {}),
      activityFactor,
      goalType,
      ...(rate.valid && rate.value !== undefined
        ? { weeklyRateKg: rate.value }
        : {}),
      ...(bmrOverride.valid && bmrOverride.value !== undefined
        ? { customBmrOverride: bmrOverride.value }
        : {}),
      ...(tdeeOverride.valid && tdeeOverride.value !== undefined
        ? { customTdeeOverride: tdeeOverride.value }
        : {}),
    };
    return profile;
  }, [
    sex,
    ageYears,
    heightCm,
    weightKg,
    activityFactor,
    goalType,
    weeklyRateKg,
    customBmrOverride,
    customTdeeOverride,
  ]);

  const energyPreview = useMemo<EnergyGoalResult | null>(() => {
    if (!currentCalculatorProfile) return null;
    try {
      return calculateEnergyGoal(currentCalculatorProfile);
    } catch {
      return null;
    }
  }, [currentCalculatorProfile]);

  const handleModeChange = (nextMode: NutritionGoalMode) => {
    if (nextMode === mode) return;
    setValidationError(null);
    setSaveSuccess(false);
    if (nextMode === 'PERCENTAGE') {
      const p = parseNonNegative(proteinG);
      const cVal = parseNonNegative(carbsG);
      const f = parseNonNegative(fatG);
      if (
        p.valid &&
        cVal.valid &&
        f.valid &&
        p.value !== undefined &&
        cVal.value !== undefined &&
        f.value !== undefined
      ) {
        const pct = percentagesFromMacros({
          proteinG: p.value,
          carbsG: cVal.value,
          fatG: f.value,
        });
        if (pct.proteinPct + pct.carbsPct + pct.fatPct > 0) {
          setProteinPct(String(pct.proteinPct));
          setCarbsPct(String(pct.carbsPct));
          setFatPct(String(pct.fatPct));
        }
      }
    } else if (livePercentageState.valid && livePercentageState.macros) {
      setProteinG(String(livePercentageState.macros.proteinG));
      setCarbsG(String(livePercentageState.macros.carbsG));
      setFatG(String(livePercentageState.macros.fatG));
    }
    setMode(nextMode);
  };

  const handleApplyRecommended = () => {
    if (!energyPreview || !currentCalculatorProfile) return;
    const recommendedKcal = Math.round(energyPreview.recommendedCalories);
    setTargetCalories(String(recommendedKcal));
    setAppliedEnergyProfile(currentCalculatorProfile);
    if (mode === 'GRAMS') {
      // Derive ratio from the current GRAMS inputs (never stale percentage state)
      const split =
        liveGramsPreview && liveGramsPreview.kcal > 0
          ? {
              proteinPct: liveGramsPreview.proteinPct,
              carbsPct: liveGramsPreview.carbsPct,
              fatPct: liveGramsPreview.fatPct,
            }
          : { proteinPct: 30, carbsPct: 40, fatPct: 30 };
      const grams = macrosFromPercentages(recommendedKcal, split);
      setProteinG(String(grams.proteinG));
      setCarbsG(String(grams.carbsG));
      setFatG(String(grams.fatG));
      setProteinPct(String(split.proteinPct));
      setCarbsPct(String(split.carbsPct));
      setFatPct(String(split.fatPct));
    }
    setValidationError(null);
    setSaveSuccess(false);
  };

  const handleSave = async () => {
    if (submittingRef.current) return;
    setSubmitError(null);
    setSaveSuccess(false);

    const parsedCalories = parsePositive(targetCalories);
    if (!parsedCalories.valid || parsedCalories.value === undefined) {
      setValidationError(t('nutritionGoals.validationCalories'));
      return;
    }

    let finalProteinG: number;
    let finalCarbsG: number;
    let finalFatG: number;
    let finalProteinPct: number | undefined;
    let finalCarbsPct: number | undefined;
    let finalFatPct: number | undefined;

    if (mode === 'PERCENTAGE') {
      const p = parseNonNegative(proteinPct);
      const cVal = parseNonNegative(carbsPct);
      const f = parseNonNegative(fatPct);
      if (
        !p.valid ||
        !cVal.valid ||
        !f.valid ||
        p.value === undefined ||
        cVal.value === undefined ||
        f.value === undefined ||
        p.value > 100 ||
        cVal.value > 100 ||
        f.value > 100 ||
        Math.abs(p.value + cVal.value + f.value - 100) >
          MACRO_PERCENTAGE_TOLERANCE + 1e-9
      ) {
        setValidationError(t('nutritionGoals.validationPercentagesSum'));
        return;
      }
      const computed = macrosFromPercentages(parsedCalories.value, {
        proteinPct: p.value,
        carbsPct: cVal.value,
        fatPct: f.value,
      });
      finalProteinG = computed.proteinG;
      finalCarbsG = computed.carbsG;
      finalFatG = computed.fatG;
      finalProteinPct = p.value;
      finalCarbsPct = cVal.value;
      finalFatPct = f.value;
    } else {
      const p = parseNonNegative(proteinG);
      const cVal = parseNonNegative(carbsG);
      const f = parseNonNegative(fatG);
      if (
        !p.valid ||
        !cVal.valid ||
        !f.valid ||
        p.value === undefined ||
        cVal.value === undefined ||
        f.value === undefined
      ) {
        setValidationError(t('nutritionGoals.validationMacros'));
        return;
      }
      finalProteinG = p.value;
      finalCarbsG = cVal.value;
      finalFatG = f.value;
    }

    const parsedFiber = parseNonNegative(fiberG);
    const parsedSodium = parseNonNegative(sodiumMg);
    if (!parsedFiber.valid || !parsedSodium.valid) {
      setValidationError(t('nutritionGoals.validationNumber'));
      return;
    }

    const parsedTrainCal = parseSigned(trainingDayCaloriesDelta);
    const parsedTrainCarbs = parseSigned(trainingDayCarbsDeltaG);
    const parsedTrainProt = parseSigned(trainingDayProteinDeltaG);
    const parsedRestCal = parseSigned(restDayCaloriesDelta);
    const parsedRestCarbs = parseSigned(restDayCarbsDeltaG);
    if (
      !parsedTrainCal.valid ||
      !parsedTrainCarbs.valid ||
      !parsedTrainProt.valid ||
      !parsedRestCal.valid ||
      !parsedRestCarbs.valid
    ) {
      setValidationError(t('nutritionGoals.validationNumber'));
      return;
    }

    let parsedExercisePct: number | undefined;
    if (exerciseCalorieMode === 'PERCENTAGE') {
      const pctRes = parseNonNegative(exerciseCaloriePercent);
      if (
        !pctRes.valid ||
        pctRes.value === undefined ||
        pctRes.value < 0 ||
        pctRes.value > 100
      ) {
        setValidationError(t('nutritionGoals.validationExercisePercent'));
        return;
      }
      parsedExercisePct = pctRes.value;
    }

    setValidationError(null);

    const payload: SaveNutritionGoalInput = {
      ...(initialGoal ? { id: initialGoal.id } : {}),
      mode,
      targetCalories: parsedCalories.value,
      proteinG: finalProteinG,
      carbsG: finalCarbsG,
      fatG: finalFatG,
      ...(finalProteinPct !== undefined ? { proteinPct: finalProteinPct } : {}),
      ...(finalCarbsPct !== undefined ? { carbsPct: finalCarbsPct } : {}),
      ...(finalFatPct !== undefined ? { fatPct: finalFatPct } : {}),
      ...(parsedFiber.value !== undefined
        ? { fiberG: parsedFiber.value }
        : { fiberG: undefined }),
      ...(parsedSodium.value !== undefined
        ? { sodiumMg: parsedSodium.value }
        : { sodiumMg: undefined }),
      ...(initialGoal?.sugarG !== undefined
        ? { sugarG: initialGoal.sugarG }
        : {}),
      ...(initialGoal?.saturatedFatG !== undefined
        ? { saturatedFatG: initialGoal.saturatedFatG }
        : {}),
      carbDisplayMode,
      netCarbsRegion,
      dashboardMode,
      ...(initialGoal?.customDashboardNutrients !== undefined
        ? { customDashboardNutrients: initialGoal.customDashboardNutrients }
        : {}),
      exerciseCalorieMode,
      ...(parsedExercisePct !== undefined
        ? { exerciseCaloriePercent: parsedExercisePct }
        : { exerciseCaloriePercent: undefined }),
      ...(parsedTrainCal.value !== undefined
        ? { trainingDayCaloriesDelta: parsedTrainCal.value }
        : { trainingDayCaloriesDelta: undefined }),
      ...(parsedTrainCarbs.value !== undefined
        ? { trainingDayCarbsDeltaG: parsedTrainCarbs.value }
        : { trainingDayCarbsDeltaG: undefined }),
      ...(parsedTrainProt.value !== undefined
        ? { trainingDayProteinDeltaG: parsedTrainProt.value }
        : { trainingDayProteinDeltaG: undefined }),
      ...(parsedRestCal.value !== undefined
        ? { restDayCaloriesDelta: parsedRestCal.value }
        : { restDayCaloriesDelta: undefined }),
      ...(parsedRestCarbs.value !== undefined
        ? { restDayCarbsDeltaG: parsedRestCarbs.value }
        : { restDayCarbsDeltaG: undefined }),
      ...(initialGoal?.dayOfWeekTargets !== undefined
        ? { dayOfWeekTargets: initialGoal.dayOfWeekTargets }
        : {}),
      ...(initialGoal?.mealGoals !== undefined
        ? { mealGoals: initialGoal.mealGoals }
        : {}),
      ...(appliedEnergyProfile !== undefined
        ? { energyProfile: appliedEnergyProfile }
        : {}),
    };

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSave(payload);
      setSaveSuccess(true);
    } catch {
      setSubmitError(t('nutritionGoals.errorGeneric'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <Label large>{t('nutritionGoals.title')}</Label>

      {/* Mode switch: GRAMS vs PERCENTAGE */}
      <View style={styles.section}>
        <Label muted>{t('nutritionGoals.modeLabel')}</Label>
        <Row>
          {nutritionGoalModes.map((m) => (
            <Button
              key={m}
              title={t(`nutritionGoals.mode.${m}`)}
              selected={mode === m}
              secondary={mode !== m}
              disabled={submitting}
              onPress={() => handleModeChange(m)}
            />
          ))}
        </Row>
      </View>

      {/* Target calories */}
      <Field
        label={t('nutritionGoals.targetCalories')}
        value={targetCalories}
        editable={!submitting}
        keyboardType="decimal-pad"
        onChangeText={(next) => {
          setTargetCalories(next);
          setValidationError(null);
        }}
      />

      {/* Macro inputs */}
      {mode === 'GRAMS' ? (
        <View style={styles.section}>
          <Field
            label={t('nutritionGoals.proteinG')}
            value={proteinG}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setProteinG(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.carbsG')}
            value={carbsG}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setCarbsG(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.fatG')}
            value={fatG}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setFatG(next);
              setValidationError(null);
            }}
          />
          {liveGramsPreview && (
            <Label muted>
              {t('nutritionGoals.gramsPercentagePreview', {
                protein: liveGramsPreview.proteinPct,
                carbs: liveGramsPreview.carbsPct,
                fat: liveGramsPreview.fatPct,
                kcal: liveGramsPreview.kcal,
              })}
            </Label>
          )}
        </View>
      ) : (
        <View style={styles.section}>
          <Field
            label={t('nutritionGoals.proteinPct')}
            value={proteinPct}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setProteinPct(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.carbsPct')}
            value={carbsPct}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setCarbsPct(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.fatPct')}
            value={fatPct}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setFatPct(next);
              setValidationError(null);
            }}
          />
          {livePercentageState.sum !== null && (
            <Text
              style={[
                styles.helperText,
                { color: livePercentageState.valid ? c.muted : c.danger },
              ]}
            >
              {t('nutritionGoals.percentageSum', {
                sum: livePercentageState.sum,
              })}
            </Text>
          )}
          {!livePercentageState.valid && (
            <View
              accessibilityRole="alert"
              style={[
                styles.banner,
                { borderColor: c.danger, backgroundColor: c.raised },
              ]}
            >
              <Text style={[styles.bannerText, { color: c.danger }]}>
                {t('nutritionGoals.validationPercentagesSum')}
              </Text>
            </View>
          )}
          {livePercentageState.valid && livePercentageState.macros && (
            <Label muted>
              {t('nutritionGoals.percentagePreview', {
                protein: livePercentageState.macros.proteinG,
                carbs: livePercentageState.macros.carbsG,
                fat: livePercentageState.macros.fatG,
              })}
            </Label>
          )}
        </View>
      )}

      {/* Optional secondary nutrient targets */}
      <Row>
        <Field
          label={t('nutritionGoals.fiberG')}
          value={fiberG}
          editable={!submitting}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setFiberG(next);
            setValidationError(null);
          }}
        />
        <Field
          label={t('nutritionGoals.sodiumMg')}
          value={sodiumMg}
          editable={!submitting}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setSodiumMg(next);
            setValidationError(null);
          }}
        />
      </Row>

      {/* Optional Mifflin-St Jeor Calculator Panel (§88) */}
      <View style={styles.section}>
        <Button
          title={
            showCalculator
              ? t('nutritionGoals.calculatorToggleHide')
              : t('nutritionGoals.calculatorToggleShow')
          }
          secondary
          disabled={submitting}
          onPress={() => setShowCalculator((prev) => !prev)}
        />

        {showCalculator && (
          <View
            style={[
              styles.panel,
              { borderColor: c.border, backgroundColor: c.raised },
            ]}
          >
            <Label large>{t('nutritionGoals.calculatorTitle')}</Label>
            <View
              style={[
                styles.banner,
                { borderColor: c.border, backgroundColor: c.surface },
              ]}
            >
              <Text style={[styles.helperText, { color: c.muted }]}>
                {t('nutritionGoals.disclaimerNonMedical')}
              </Text>
            </View>

            <View style={styles.section}>
              <Label muted>{t('nutritionGoals.sexLabel')}</Label>
              <Row>
                {biologicalSexValues.map((option) => (
                  <Button
                    key={option}
                    title={t(`nutritionGoals.sex.${option}`)}
                    selected={sex === option}
                    secondary={sex !== option}
                    disabled={submitting}
                    onPress={() => setSex(option)}
                  />
                ))}
              </Row>
            </View>

            <Row>
              <Field
                label={t('nutritionGoals.ageYears')}
                value={ageYears}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setAgeYears}
              />
              <Field
                label={t('nutritionGoals.heightCm')}
                value={heightCm}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setHeightCm}
              />
              <Field
                label={t('nutritionGoals.weightKg')}
                value={weightKg}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setWeightKg}
              />
            </Row>

            <View style={styles.section}>
              <Label muted>{t('nutritionGoals.activityFactor')}</Label>
              <Row>
                {ACTIVITY_PRESETS.map((preset) => (
                  <Button
                    key={preset.value}
                    title={t(preset.key)}
                    selected={activityFactor === preset.value}
                    secondary={activityFactor !== preset.value}
                    disabled={submitting}
                    onPress={() => setActivityFactor(preset.value)}
                  />
                ))}
              </Row>
            </View>

            <View style={styles.section}>
              <Label muted>{t('nutritionGoals.goalTypeLabel')}</Label>
              <Row>
                {energyGoalTypes.map((type) => (
                  <Button
                    key={type}
                    title={t(`nutritionGoals.goalType.${type}`)}
                    selected={goalType === type}
                    secondary={goalType !== type}
                    disabled={submitting}
                    onPress={() => setGoalType(type)}
                  />
                ))}
              </Row>
            </View>

            {goalType !== 'MAINTAIN' && (
              <Field
                label={t('nutritionGoals.weeklyRateKg')}
                value={weeklyRateKg}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setWeeklyRateKg}
              />
            )}

            <Row>
              <Field
                label={t('nutritionGoals.customBmrOverride')}
                value={customBmrOverride}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setCustomBmrOverride}
              />
              <Field
                label={t('nutritionGoals.customTdeeOverride')}
                value={customTdeeOverride}
                editable={!submitting}
                keyboardType="decimal-pad"
                onChangeText={setCustomTdeeOverride}
              />
            </Row>

            {energyPreview ? (
              <View style={styles.section}>
                <Label>
                  {t('nutritionGoals.previewBmr', { bmr: energyPreview.bmr })}
                </Label>
                <Label>
                  {t('nutritionGoals.previewTdee', {
                    tdee: energyPreview.tdee,
                  })}
                </Label>
                <Label large>
                  {t('nutritionGoals.previewRecommended', {
                    calories: Math.round(energyPreview.recommendedCalories),
                  })}
                </Label>
                {energyPreview.clampedToFloor && (
                  <Label muted>{t('nutritionGoals.previewFloorNotice')}</Label>
                )}
                <Button
                  title={t('nutritionGoals.applyRecommended')}
                  disabled={submitting}
                  onPress={handleApplyRecommended}
                />
              </View>
            ) : (
              <Label muted>{t('nutritionGoals.validationCalculator')}</Label>
            )}
          </View>
        )}
      </View>

      {/* Training / Rest day deltas (§85–§86) */}
      <View style={styles.section}>
        <Label muted>{t('nutritionGoals.trainingDeltasTitle')}</Label>
        <Row>
          <Field
            label={t('nutritionGoals.trainingDayCaloriesDelta')}
            value={trainingDayCaloriesDelta}
            editable={!submitting}
            keyboardType="numbers-and-punctuation"
            onChangeText={(next) => {
              setTrainingDayCaloriesDelta(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.trainingDayCarbsDeltaG')}
            value={trainingDayCarbsDeltaG}
            editable={!submitting}
            keyboardType="numbers-and-punctuation"
            onChangeText={(next) => {
              setTrainingDayCarbsDeltaG(next);
              setValidationError(null);
            }}
          />
        </Row>
        <Field
          label={t('nutritionGoals.trainingDayProteinDeltaG')}
          value={trainingDayProteinDeltaG}
          editable={!submitting}
          keyboardType="numbers-and-punctuation"
          onChangeText={(next) => {
            setTrainingDayProteinDeltaG(next);
            setValidationError(null);
          }}
        />
        <Row>
          <Field
            label={t('nutritionGoals.restDayCaloriesDelta')}
            value={restDayCaloriesDelta}
            editable={!submitting}
            keyboardType="numbers-and-punctuation"
            onChangeText={(next) => {
              setRestDayCaloriesDelta(next);
              setValidationError(null);
            }}
          />
          <Field
            label={t('nutritionGoals.restDayCarbsDeltaG')}
            value={restDayCarbsDeltaG}
            editable={!submitting}
            keyboardType="numbers-and-punctuation"
            onChangeText={(next) => {
              setRestDayCarbsDeltaG(next);
              setValidationError(null);
            }}
          />
        </Row>
      </View>

      {/* Exercise calorie mode (§89) */}
      <View style={styles.section}>
        <Label muted>{t('nutritionGoals.exerciseModeTitle')}</Label>
        <Row>
          {exerciseCalorieModes.map((exMode) => (
            <Button
              key={exMode}
              title={t(`nutritionGoals.exerciseMode.${exMode}`)}
              selected={exerciseCalorieMode === exMode}
              secondary={exerciseCalorieMode !== exMode}
              disabled={submitting}
              onPress={() => {
                setExerciseCalorieMode(exMode);
                setValidationError(null);
              }}
            />
          ))}
        </Row>
        {exerciseCalorieMode === 'PERCENTAGE' && (
          <Field
            label={t('nutritionGoals.exerciseCaloriePercent')}
            value={exerciseCaloriePercent}
            editable={!submitting}
            keyboardType="decimal-pad"
            onChangeText={(next) => {
              setExerciseCaloriePercent(next);
              setValidationError(null);
            }}
          />
        )}
      </View>

      {/* Net Carbs (§91) */}
      <View style={styles.section}>
        <Label muted>{t('nutritionGoals.netCarbsTitle')}</Label>
        <Row>
          {carbDisplayModes.map((carbMode) => (
            <Button
              key={carbMode}
              title={t(`nutritionGoals.carbDisplayMode.${carbMode}`)}
              selected={carbDisplayMode === carbMode}
              secondary={carbDisplayMode !== carbMode}
              disabled={submitting}
              onPress={() => setCarbDisplayMode(carbMode)}
            />
          ))}
        </Row>
        <Label muted>{t('nutritionGoals.netCarbsRegionLabel')}</Label>
        <Row>
          {netCarbsRegions.map((region) => (
            <Button
              key={region}
              title={t(`nutritionGoals.netCarbsRegion.${region}`)}
              selected={netCarbsRegion === region}
              secondary={netCarbsRegion !== region}
              disabled={submitting}
              onPress={() => setNetCarbsRegion(region)}
            />
          ))}
        </Row>
        <View
          style={[
            styles.banner,
            { borderColor: c.border, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.helperText, { color: c.muted }]}>
            {t(`nutritionGoals.netCarbsExplain.${netCarbsRegion}`)}
          </Text>
        </View>
      </View>

      {/* Dashboard mode (§92) */}
      <View style={styles.section}>
        <Label muted>{t('nutritionGoals.dashboardModeTitle')}</Label>
        <Row>
          {nutritionDashboardModes.map((dashMode) => (
            <Button
              key={dashMode}
              title={t(`nutritionGoals.dashboardMode.${dashMode}`)}
              selected={dashboardMode === dashMode}
              secondary={dashboardMode !== dashMode}
              disabled={submitting}
              onPress={() => setDashboardMode(dashMode)}
            />
          ))}
        </Row>
      </View>

      {validationError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {validationError}
          </Text>
        </View>
      )}

      {submitError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {submitError}
          </Text>
        </View>
      )}

      {saveSuccess && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.accent, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.accent }]}>
            {tNutrition(locale, 'nutrition.goals.savedSuccess')}
          </Text>
        </View>
      )}

      <Row>
        <Button
          title={
            submitting ? t('nutritionGoals.saving') : t('nutritionGoals.save')
          }
          disabled={submitting}
          onPress={() => {
            void handleSave();
          }}
        />
        {onCancel && (
          <Button
            title={t('nutritionGoals.cancel')}
            secondary
            disabled={submitting}
            onPress={onCancel}
          />
        )}
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xs,
  },
  panel: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  bannerText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  helperText: {
    fontSize: typography.caption,
  },
});
