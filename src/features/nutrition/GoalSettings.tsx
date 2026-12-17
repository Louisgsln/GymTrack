import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button } from '../../components/ui';
import { tNutrition } from '../../i18n/nutritionCore';
import {
  tNutritionGoals,
  type NutritionGoalsKey,
} from '../../i18n/nutritionGoals';
import { tToday } from '../../i18n/today';
import type { SaveNutritionGoalInput } from '../../services/nutritionGoals';
import { radius } from '../../theme/radius';
import { iconTile, inset, panel } from '../../theme/surfaces';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  nutritionGoalModes,
  type EnergyProfile,
  type NutritionGoal,
  type NutritionGoalMode,
} from '../../types/nutritionAdvanced';
import { AdvancedGoalSheet, type AdvancedGoals } from './AdvancedGoalSheet';
import { CalorieEstimateSheet } from './CalorieEstimateSheet';
import {
  CARBS_KCAL_PER_GRAM,
  FAT_KCAL_PER_GRAM,
  MACRO_PERCENTAGE_TOLERANCE,
  macrosFromPercentages,
  percentagesFromMacros,
  PROTEIN_KCAL_PER_GRAM,
  type MacroGrams,
  type MacroPercentages,
} from './goals';

export interface GoalSettingsProps {
  initialGoal?: NutritionGoal | null;
  locale?: 'fr' | 'en';
  onSave: (input: SaveNutritionGoalInput) => Promise<void> | void;
  onCancel?: () => void;
}

const nutrients = ['protein', 'carbs', 'fat'] as const;
type Nutrient = (typeof nutrients)[number];
type MacroDraft = Record<Nutrient, string>;
const defaultSplit = { proteinPct: 30, carbsPct: 40, fatPct: 30 };
const defaultGrams = { proteinG: 180, carbsG: 240, fatG: 80 };
const step = 50;

function numeric(text: string): number {
  return /^\d+([.,]\d+)?$/.test(text.trim())
    ? Number(text.replace(',', '.'))
    : NaN;
}

function validGrams(values: MacroGrams) {
  return (
    values.proteinG >= 0 &&
    values.proteinG <= 2000 &&
    values.carbsG >= 0 &&
    values.carbsG <= 4000 &&
    values.fatG >= 0 &&
    values.fatG <= 1000
  );
}

function gramDraft(grams: MacroGrams): MacroDraft {
  return {
    protein: String(grams.proteinG),
    carbs: String(grams.carbsG),
    fat: String(grams.fatG),
  };
}
function percentDraft(pct: MacroPercentages): MacroDraft {
  return {
    protein: String(pct.proteinPct),
    carbs: String(pct.carbsPct),
    fat: String(pct.fatPct),
  };
}

function initialSplit(goal?: NutritionGoal | null) {
  if (!goal) return defaultSplit;
  const { proteinPct, carbsPct, fatPct } = goal;
  if (
    proteinPct !== undefined &&
    carbsPct !== undefined &&
    fatPct !== undefined
  ) {
    return { proteinPct, carbsPct, fatPct };
  }
  return goal.proteinG || goal.carbsG || goal.fatG
    ? percentagesFromMacros(goal)
    : defaultSplit;
}

function initialOptions(goal?: NutritionGoal | null): AdvancedGoals {
  return {
    fiberG: goal?.fiberG,
    sodiumMg: goal?.sodiumMg,
    exerciseCalorieMode: goal?.exerciseCalorieMode ?? 'OFF',
    exerciseCaloriePercent: goal?.exerciseCaloriePercent,
    trainingDayCaloriesDelta: goal?.trainingDayCaloriesDelta,
    trainingDayCarbsDeltaG: goal?.trainingDayCarbsDeltaG,
    trainingDayProteinDeltaG: goal?.trainingDayProteinDeltaG,
    restDayCaloriesDelta: goal?.restDayCaloriesDelta,
    restDayCarbsDeltaG: goal?.restDayCarbsDeltaG,
    dashboardMode: goal?.dashboardMode ?? 'MACROS',
    carbDisplayMode: goal?.carbDisplayMode ?? 'TOTAL_CARBS',
    netCarbsRegion: goal?.netCarbsRegion ?? 'EU',
  };
}

export function GoalSettings({
  initialGoal,
  locale = 'fr',
  onSave,
  onCancel,
}: GoalSettingsProps) {
  const c = useTheme();
  const t = (key: NutritionGoalsKey) => tNutritionGoals(locale, key);
  const number = (n: number, digits = 1) =>
    n
      .toLocaleString(locale, { maximumFractionDigits: digits })
      .replaceAll('\u202f', '\u00a0');
  const [sheet, setSheet] = useState<'estimate' | 'advanced' | null>(null);
  const [calorieText, setCalorieText] = useState(
    String(initialGoal?.targetCalories ?? 2400),
  );
  const [mode, setMode] = useState<NutritionGoalMode>(
    initialGoal?.mode ?? 'GRAMS',
  );
  const [grams, setGrams] = useState(() =>
    gramDraft(initialGoal ?? defaultGrams),
  );
  const [percents, setPercents] = useState(() =>
    percentDraft(initialSplit(initialGoal)),
  );
  const [options, setOptions] = useState(() => initialOptions(initialGoal));
  const [profile, setProfile] = useState(initialGoal?.energyProfile);
  const [feedback, setFeedback] = useState<'saved' | 'error' | 'saving' | null>(
    null,
  );
  const saving = useRef(false);
  const busy = feedback === 'saving';
  const [focus, setFocus] = useState<Nutrient | 'calories' | null>(null);

  const calories = numeric(calorieText);
  const validCalories = calories >= 1 && calories <= 25000;
  const byPercent = mode === 'PERCENTAGE';
  const gramValues = {
    proteinG: numeric(grams.protein),
    carbsG: numeric(grams.carbs),
    fatG: numeric(grams.fat),
  };
  const pctValues = {
    proteinPct: numeric(percents.protein),
    carbsPct: numeric(percents.carbs),
    fatPct: numeric(percents.fat),
  };
  const sum = pctValues.proteinPct + pctValues.carbsPct + pctValues.fatPct;
  const validSplit =
    Object.values(pctValues).every((n) => n >= 0 && n <= 100) &&
    Math.abs(sum - 100) <= MACRO_PERCENTAGE_TOLERANCE + 1e-9;
  const actualGrams = byPercent
    ? validSplit && validCalories
      ? macrosFromPercentages(calories, pctValues)
      : null
    : gramValues;
  const split = byPercent
    ? validSplit
      ? pctValues
      : null
    : validGrams(gramValues)
      ? percentagesFromMacros(gramValues)
      : null;
  const hasSplit = split && Object.values(split).some((value) => value > 0);
  const macroCalories =
    actualGrams && validGrams(actualGrams)
      ? Math.round(
          actualGrams.proteinG * PROTEIN_KCAL_PER_GRAM +
            actualGrams.carbsG * CARBS_KCAL_PER_GRAM +
            actualGrams.fatG * FAT_KCAL_PER_GRAM,
        )
      : null;
  const invalidMacros =
    byPercent && !validSplit
      ? t('nutritionGoals.validationPercentagesSum')
      : actualGrams && !validGrams(actualGrams)
        ? t('nutritionGoals.validationMacros')
        : null;
  const canBalance =
    !byPercent &&
    validCalories &&
    hasSplit &&
    macroCalories !== null &&
    Math.abs(macroCalories - calories) > 1;
  const macroTotal = byPercent
    ? Number.isFinite(sum)
      ? number(sum, 2) + '%'
      : '—'
    : macroCalories !== null
      ? number(macroCalories) + ' kcal'
      : '—';

  function switchMode(next: NutritionGoalMode) {
    if (mode === next) return;
    if (next === 'PERCENTAGE' && hasSplit) setPercents(percentDraft(split));
    if (next === 'GRAMS' && actualGrams) setGrams(gramDraft(actualGrams));
    setMode(next);
    setFeedback(null);
  }

  function adjustGrams(kcal: number) {
    const ratio = hasSplit ? split : defaultSplit;
    setGrams(gramDraft(macrosFromPercentages(kcal, ratio)));
    setFeedback(null);
  }
  function applyEstimate(kcal: number, energyProfile: EnergyProfile) {
    setCalorieText(String(kcal));
    setProfile(energyProfile);
    if (!byPercent) adjustGrams(kcal);
    setFeedback(null);
    setSheet(null);
  }
  const save = async () => {
    if (saving.current || !validCalories || !actualGrams || invalidMacros)
      return;
    saving.current = true;
    setFeedback('saving');
    try {
      await onSave({
        ...(initialGoal
          ? {
              id: initialGoal.id,
              sugarG: initialGoal.sugarG,
              saturatedFatG: initialGoal.saturatedFatG,
              customDashboardNutrients: initialGoal.customDashboardNutrients,
              dayOfWeekTargets: initialGoal.dayOfWeekTargets,
              mealGoals: initialGoal.mealGoals,
            }
          : {}),
        ...options,
        mode,
        targetCalories: calories,
        ...actualGrams,
        ...(byPercent ? pctValues : {}),
        ...(profile ? { energyProfile: profile } : {}),
      });
      setFeedback('saved');
    } catch {
      setFeedback('error');
    } finally {
      saving.current = false;
    }
  };

  function stepButton(direction: -1 | 1) {
    const next = calories + direction * step;
    const disabled = busy || !validCalories || next < 1 || next > 25000;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(
          direction === 1 ? 'nutritionGoals.more' : 'nutritionGoals.less',
        )}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          setCalorieText(String(Math.round(next * 100) / 100));
          setFeedback(null);
        }}
        style={({ pressed }) => [
          iconTile(c, 44),
          { opacity: disabled ? 0.35 : pressed ? 0.65 : 1 },
        ]}
      >
        <Icon
          name={direction === 1 ? 'plus' : 'minus'}
          size={21}
          color={c.accent}
        />
      </Pressable>
    );
  }

  return (
    <View style={s.page}>
      <View style={[panel(c), s.calorieCard]}>
        <View style={s.row}>
          <Icon name="flame" color={c.accent} size={21} />
          <Text style={[s.sectionTitle, { flex: 1, color: c.text }]}>
            {t('nutritionGoals.daily')}
          </Text>
          <Pressable
            accessibilityLabel={t('nutritionGoals.calculatorToggleShow')}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => setSheet('estimate')}
            style={({ pressed }) => [s.link, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[s.linkText, { color: c.accent }]}>
              {t('nutritionGoals.estimate')}
            </Text>
            <Icon name="chevron-right" size={16} color={c.accent} />
          </Pressable>
        </View>
        <View style={s.target}>
          {stepButton(-1)}
          <View
            style={[
              s.valueBlock,
              focus === 'calories' && { backgroundColor: c.raised },
            ]}
          >
            <TextInput
              testID="goal-calories"
              accessibilityLabel={t('nutritionGoals.targetCalories')}
              editable={!busy}
              selectTextOnFocus
              keyboardType="decimal-pad"
              returnKeyType="done"
              value={
                locale === 'fr' && focus !== 'calories'
                  ? calorieText.replace('.', ',')
                  : calorieText
              }
              onChangeText={(value) => {
                setCalorieText(value);
                setFeedback(null);
              }}
              onFocus={() => setFocus('calories')}
              onBlur={() => setFocus(null)}
              style={[s.amount, { color: validCalories ? c.text : c.danger }]}
            />
            <Text style={[s.unit, { color: c.muted }]}>kcal</Text>
          </View>
          {stepButton(1)}
        </View>
        {!validCalories && (
          <Text accessibilityRole="alert" style={[s.note, { color: c.danger }]}>
            {t('nutritionGoals.validationCalories')}
          </Text>
        )}
      </View>

      <View style={[panel(c), s.macroCard]}>
        <View style={s.row}>
          <View style={s.macroHeading}>
            <Text style={[s.sectionTitle, { color: c.text }]}>
              {t('nutritionGoals.macros')}
            </Text>
            <Text
              accessibilityLabel={
                t('nutritionGoals.macroTotal') + ' ' + macroTotal
              }
              style={[
                s.totalValue,
                { color: invalidMacros ? c.danger : c.muted },
              ]}
            >
              {macroTotal}
            </Text>
          </View>
          <View style={[s.segment, { backgroundColor: c.raised }]}>
            {nutritionGoalModes.map((value) => {
              const selected = value === mode;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={t(`nutritionGoals.mode.${value}`)}
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => switchMode(value)}
                  hitSlop={{ top: 5, bottom: 5 }}
                  style={({ pressed }) => [
                    s.switch,
                    {
                      backgroundColor: selected ? c.primary : 'transparent',
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      s.switchText,
                      { color: selected ? c.onPrimary : c.muted },
                    ]}
                  >
                    {value === 'GRAMS' ? 'g' : '%'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View
          style={[s.track, { backgroundColor: c.raised }]}
          testID="goal-macro-distribution"
        >
          {hasSplit &&
            nutrients.map((key) => {
              const percent = split[`${key}Pct`];
              return percent > 0 ? (
                <View
                  key={key}
                  style={{ flex: percent, backgroundColor: c[key] }}
                />
              ) : null;
            })}
        </View>
        {nutrients.map((key) => {
          const secondary = byPercent
            ? actualGrams?.[`${key}G`]
            : split?.[`${key}Pct`];
          const label = byPercent
            ? t(`nutritionGoals.${key}Pct`)
            : t(`nutritionGoals.${key}G`);
          const raw = (byPercent ? percents : grams)[key];
          return (
            <View style={s.row} key={key}>
              <View style={[s.dot, { backgroundColor: c[key] }]} />
              <Text style={[s.nutrient, { color: c.text }]}>
                {tToday(locale, `today.nutrition.${key}`)}
              </Text>
              <Text style={[s.secondary, { color: c.muted }]}>
                {secondary === undefined
                  ? '—'
                  : number(secondary, 2) + (byPercent ? ' g' : ' %')}
              </Text>
              <View
                style={[
                  inset(c),
                  s.quantity,
                  { borderColor: focus === key ? c.accent : c.border },
                ]}
              >
                <TextInput
                  accessibilityLabel={label}
                  editable={!busy}
                  selectTextOnFocus
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  value={
                    locale === 'fr' && focus !== key
                      ? raw.replace('.', ',')
                      : raw
                  }
                  onFocus={() => setFocus(key)}
                  onBlur={() => setFocus(null)}
                  onChangeText={(text) => {
                    const update = byPercent ? setPercents : setGrams;
                    update((prev) => ({ ...prev, [key]: text }));
                    setFeedback(null);
                  }}
                  style={[s.input, { color: c.text }]}
                />
                <Text style={[s.suffix, { color: c.muted }]}>
                  {byPercent ? '%' : 'g'}
                </Text>
              </View>
            </View>
          );
        })}
        {invalidMacros && (
          <Text accessibilityRole="alert" style={[s.note, { color: c.danger }]}>
            {invalidMacros}
          </Text>
        )}
        {canBalance && (
          <Button
            title={t('nutritionGoals.balance')}
            secondary
            disabled={busy}
            onPress={() => adjustGrams(calories)}
          />
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('nutritionGoals.advanced')}
        disabled={busy}
        onPress={() => setSheet('advanced')}
        style={({ pressed }) => [
          panel(c),
          s.row,
          s.more,
          { opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Icon name="sliders-horizontal" size={20} color={c.accent} />
        <Text style={[s.nutrient, { color: c.text }]}>
          {t('nutritionGoals.advanced')}
        </Text>
        <Icon name="chevron-right" size={18} color={c.muted} />
      </Pressable>
      {(feedback === 'saved' || feedback === 'error') && (
        <Text
          accessibilityRole="alert"
          style={[
            s.note,
            { color: feedback === 'saved' ? c.success : c.danger },
          ]}
        >
          {feedback === 'saved'
            ? tNutrition(locale, 'nutrition.goals.savedSuccess')
            : t('nutritionGoals.errorGeneric')}
        </Text>
      )}
      <Button
        title={t(busy ? 'nutritionGoals.saving' : 'nutritionGoals.save')}
        onPress={save}
        disabled={busy || !validCalories || !!invalidMacros}
      />
      {onCancel && (
        <Button
          secondary
          title={t('nutritionGoals.cancel')}
          onPress={onCancel}
          disabled={busy}
        />
      )}
      {sheet === 'estimate' && (
        <CalorieEstimateSheet
          locale={locale}
          initialProfile={profile}
          onApply={applyEstimate}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'advanced' && (
        <AdvancedGoalSheet
          locale={locale}
          value={options}
          onClose={() => setSheet(null)}
          onApply={(next) => {
            setOptions(next);
            setFeedback(null);
            setSheet(null);
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  calorieCard: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 44 },
  linkText: { fontSize: 14, fontWeight: '700' },
  target: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  valueBlock: {
    flex: 1,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amount: {
    fontFamily: fontFace('800'),
    fontSize: 36,
    textAlign: 'center',
    padding: 0,
    minHeight: 48,
    minWidth: 56,
    flexShrink: 1,
    letterSpacing: -1.6,
    fontVariant: ['tabular-nums'],
  },
  unit: { fontSize: 14, fontWeight: '600', marginTop: 12 },
  macroCard: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
  },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.md },
  switch: {
    minWidth: 46,
    minHeight: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: { fontSize: 15, fontWeight: '700' },
  track: {
    height: 8,
    flexDirection: 'row',
    gap: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginVertical: 3,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  nutrient: { flex: 1, fontSize: 15, fontWeight: '600', letterSpacing: -0.25 },
  secondary: { fontSize: 13, fontVariant: ['tabular-nums'] },
  quantity: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    width: 89,
    paddingHorizontal: 9,
    gap: 4,
  },
  input: {
    flex: 1,
    fontFamily: fontFace('700'),
    minHeight: 44,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 16,
    padding: 0,
  },
  suffix: { fontSize: 14, fontWeight: '600' },
  macroHeading: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: 8,
  },
  totalValue: { fontSize: 13, fontWeight: '600' },
  note: { fontSize: 14, lineHeight: 19 },
  more: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 16 },
});
