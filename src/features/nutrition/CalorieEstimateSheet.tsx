import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import {
  tNutritionGoals,
  type NutritionGoalsKey,
} from '../../i18n/nutritionGoals';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  biologicalSexValues,
  energyGoalTypes,
  type EnergyProfile,
} from '../../types/nutritionAdvanced';
import { calculateEnergyGoal } from './goals';
import { GoalChoices, GoalNumber } from './GoalControls';

const levels = [
  [1.2, 'sedentary'],
  [1.375, 'light'],
  [1.55, 'moderate'],
  [1.725, 'active'],
  [1.9, 'veryActive'],
] as const;

const text = (value?: number) => (value === undefined ? '' : String(value));
function number(raw: string) {
  const clean = raw.trim();
  if (!clean) return undefined;
  return /^\d+([.,]\d+)?$/.test(clean) ? Number(clean.replace(',', '.')) : NaN;
}

export function CalorieEstimateSheet({
  locale,
  initialProfile,
  onApply,
  onClose,
}: {
  locale: 'fr' | 'en';
  initialProfile?: EnergyProfile;
  onApply: (calories: number, profile: EnergyProfile) => void;
  onClose: () => void;
}) {
  const c = useTheme();
  const t = (key: NutritionGoalsKey) => tNutritionGoals(locale, key);
  const [sex, setSex] = useState(initialProfile?.sex ?? 'UNSPECIFIED');
  const [age, setAge] = useState(text(initialProfile?.ageYears));
  const [height, setHeight] = useState(text(initialProfile?.heightCm));
  const [weight, setWeight] = useState(text(initialProfile?.weightKg));
  const [activity, setActivity] = useState(
    initialProfile?.activityFactor ?? 1.55,
  );
  const [goal, setGoal] = useState(initialProfile?.goalType ?? 'MAINTAIN');
  const [rate, setRate] = useState(text(initialProfile?.weeklyRateKg ?? 0.5));
  const [bmr, setBmr] = useState(text(initialProfile?.customBmrOverride));
  const [tdee, setTdee] = useState(text(initialProfile?.customTdeeOverride));
  const [custom, setCustom] = useState(Boolean(bmr || tdee));

  const profile: EnergyProfile = {
    sex,
    ageYears: number(age),
    heightCm: number(height),
    weightKg: number(weight),
    activityFactor: activity,
    goalType: goal,
    weeklyRateKg: goal === 'MAINTAIN' ? undefined : number(rate),
    customBmrOverride: number(bmr),
    customTdeeOverride: number(tdee),
  };
  let estimate;
  try {
    estimate = calculateEnergyGoal(profile);
  } catch {
    // An incomplete draft is normal while editing.
  }
  const calories = estimate ? Math.round(estimate.recommendedCalories) : 0;
  const valid = calories > 0 && calories <= 25000;
  return (
    <Sheet
      visible
      keyboardAware
      title={t('nutritionGoals.calculatorTitle')}
      onClose={onClose}
    >
      <GoalChoices
        label={t('nutritionGoals.sexLabel')}
        value={sex}
        onChange={setSex}
        options={biologicalSexValues.map((value) => ({
          value,
          label: t(`nutritionGoals.sex.${value}`),
        }))}
      />
      <View style={s.row}>
        <GoalNumber
          label={t('nutritionGoals.ageYears')}
          shortLabel={t('nutritionGoals.age')}
          value={age}
          onChange={setAge}
        />
        <GoalNumber
          label={t('nutritionGoals.heightCm')}
          shortLabel={t('nutritionGoals.height')}
          value={height}
          onChange={setHeight}
          unit="cm"
        />
        <GoalNumber
          label={t('nutritionGoals.weightKg')}
          shortLabel={t('nutritionGoals.weight')}
          value={weight}
          onChange={setWeight}
          unit="kg"
        />
      </View>
      <GoalChoices
        label={t('nutritionGoals.activityFactor')}
        value={activity}
        onChange={setActivity}
        options={levels.map(([value, key]) => ({
          value,
          label: t(`nutritionGoals.activity.${key}`),
        }))}
      />
      <GoalChoices
        label={t('nutritionGoals.goalTypeLabel')}
        value={goal}
        onChange={setGoal}
        options={energyGoalTypes.map((value) => ({
          value,
          label: t(`nutritionGoals.goalType.${value}`),
        }))}
      />
      {goal !== 'MAINTAIN' && (
        <GoalNumber
          label={t('nutritionGoals.weeklyRateKg')}
          value={rate}
          onChange={setRate}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: custom }}
        accessibilityLabel={t('nutritionGoals.personalize')}
        onPress={() => setCustom(!custom)}
        style={s.disclosure}
      >
        <Text style={{ color: c.accent, fontWeight: '600' }}>
          {t('nutritionGoals.personalize')}
        </Text>
        <View style={{ transform: [{ rotate: custom ? '180deg' : '0deg' }] }}>
          <Icon name="chevron-down" size={18} color={c.accent} />
        </View>
      </Pressable>
      {custom && (
        <View style={s.row}>
          <GoalNumber
            label={t('nutritionGoals.customBmrOverride')}
            shortLabel={t('nutritionGoals.resting')}
            value={bmr}
            onChange={setBmr}
            unit="kcal"
          />
          <GoalNumber
            label={t('nutritionGoals.customTdeeOverride')}
            shortLabel={t('nutritionGoals.expenditure')}
            value={tdee}
            onChange={setTdee}
            unit="kcal"
          />
        </View>
      )}
      <View style={[inset(c), s.result]}>
        {valid ? (
          <>
            <Text style={{ color: c.muted }}>
              {t('nutritionGoals.estimated')}
            </Text>
            <Text style={[s.amount, { color: c.text }]}>
              {calories + ' kcal'}
            </Text>
            {estimate?.clampedToFloor && (
              <Text style={{ color: c.muted }}>
                {t('nutritionGoals.previewFloorNotice')}
              </Text>
            )}
          </>
        ) : (
          <Text style={{ color: c.muted }}>
            {t('nutritionGoals.validationCalculator')}
          </Text>
        )}
        <Text style={[s.note, { color: c.muted }]}>
          {t('nutritionGoals.disclaimerNonMedical')}
        </Text>
      </View>
      <Button
        title={t('nutritionGoals.applyRecommended')}
        disabled={!valid}
        onPress={() => onApply(calories, profile)}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    alignItems: 'flex-end',
  },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  result: { padding: 14, gap: 4 },
  amount: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8 },
  note: { fontSize: 13, lineHeight: 18 },
});
