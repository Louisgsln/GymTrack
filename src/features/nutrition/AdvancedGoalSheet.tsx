import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import {
  tNutritionGoals,
  type NutritionGoalsKey,
} from '../../i18n/nutritionGoals';
import type { SaveNutritionGoalInput } from '../../services/nutritionGoals';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import {
  carbDisplayModes,
  exerciseCalorieModes,
  netCarbsRegions,
  nutritionDashboardModes,
  nutritionGoalSchema,
} from '../../types/nutritionAdvanced';
import { GoalChoices, GoalNumber, GoalSection } from './GoalControls';
import { DEFAULT_EXERCISE_CALORIE_PERCENT } from './goals';

const numericFields = [
  'fiberG',
  'sodiumMg',
  'trainingDayCaloriesDelta',
  'trainingDayCarbsDeltaG',
  'trainingDayProteinDeltaG',
  'restDayCaloriesDelta',
  'restDayCarbsDeltaG',
  'exerciseCaloriePercent',
] as const;
type NumericField = (typeof numericFields)[number];
type Tab = 'nutrients' | 'activity' | 'display';
export type AdvancedGoals = Pick<
  SaveNutritionGoalInput,
  | NumericField
  | 'exerciseCalorieMode'
  | 'carbDisplayMode'
  | 'netCarbsRegion'
  | 'dashboardMode'
>;

const fieldTab = (name: NumericField): Tab =>
  name === 'fiberG' || name === 'sodiumMg' ? 'nutrients' : 'activity';

export function AdvancedGoalSheet({
  locale,
  value,
  onApply,
  onClose,
}: {
  locale: 'fr' | 'en';
  value: AdvancedGoals;
  onApply: (next: AdvancedGoals) => void;
  onClose: () => void;
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const t = (key: NutritionGoalsKey) => tNutritionGoals(locale, key);
  const [tab, setTab] = useState<Tab>('nutrients');
  const [draft, setDraft] = useState<Partial<Record<NumericField, string>>>({});
  const [exerciseMode, setExerciseMode] = useState(
    value.exerciseCalorieMode ?? 'OFF',
  );
  const [carbs, setCarbs] = useState(value.carbDisplayMode ?? 'TOTAL_CARBS');
  const [region, setRegion] = useState(value.netCarbsRegion ?? 'EU');
  const [dashboard, setDashboard] = useState(value.dashboardMode ?? 'MACROS');
  const [attempted, setAttempted] = useState(false);

  const tabs = [
    ['nutrients', fr ? 'Nutriments' : 'Nutrients'],
    ['activity', fr ? 'Activité' : 'Activity'],
    ['display', fr ? 'Affichage' : 'Display'],
  ] as const;
  const exerciseLabels = {
    OFF: fr ? '0 %' : '0%',
    ADD_TO_GOAL: fr ? '100 %' : '100%',
    PERCENTAGE: fr ? 'Au choix' : 'Custom',
  };
  const text = (name: NumericField) => {
    const saved =
      value[name] ??
      (name === 'exerciseCaloriePercent'
        ? DEFAULT_EXERCISE_CALORIE_PERCENT
        : '');
    return (
      draft[name] ?? (fr ? String(saved).replace('.', ',') : String(saved))
    );
  };
  const errors: Partial<Record<NumericField, string>> = {};
  const numbers: Partial<Record<NumericField, number>> = {};
  for (const name of numericFields) {
    const percent = name === 'exerciseCaloriePercent';
    const raw = text(name).trim().replace(',', '.');
    // Explicit undefined clears a previously saved optional value.
    if ((percent && exerciseMode !== 'PERCENTAGE') || (!percent && !raw)) {
      numbers[name] = undefined;
      continue;
    }
    const limit = nutritionGoalSchema.shape[name].unwrap();
    const parsed = Number(raw);
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw) || !limit.safeParse(parsed).success) {
      errors[name] = fr
        ? `De ${limit.minValue} à ${limit.maxValue}`
        : `${limit.minValue} to ${limit.maxValue}`;
    } else {
      numbers[name] = parsed;
    }
  }
  const apply = () => {
    const invalid = numericFields.find((name) => errors[name]);
    if (invalid) {
      setAttempted(true);
      setTab(fieldTab(invalid));
      return;
    }
    onApply({
      ...numbers,
      exerciseCalorieMode: exerciseMode,
      carbDisplayMode: carbs,
      netCarbsRegion: region,
      dashboardMode: dashboard,
    });
  };
  const field = (name: NumericField, label: string, unit: string) => (
    <GoalNumber
      locale={locale}
      label={t(`nutritionGoals.${name}`)}
      shortLabel={label}
      unit={unit}
      signed={name.includes('Delta')}
      value={text(name)}
      onChange={(next) => setDraft((prev) => ({ ...prev, [name]: next }))}
      error={attempted ? errors[name] : undefined}
    />
  );
  return (
    <Sheet
      title={t('nutritionGoals.advanced')}
      visible
      onClose={onClose}
      keyboardAware
      fixedBody="fit"
    >
      <View style={[s.tabs, { backgroundColor: c.raised }]}>
        {tabs.map(([id, title]) => {
          const selected = id === tab;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityLabel={title}
              accessibilityState={{ selected }}
              onPress={() => setTab(id)}
              style={({ pressed }) => [
                s.tab,
                selected && { backgroundColor: c.primary },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text
                style={[
                  s.tabLabel,
                  { color: selected ? c.onPrimary : c.muted },
                ]}
              >
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView
        key={tab}
        style={s.scroll}
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'nutrients' && (
          <GoalSection
            icon="apple"
            title={fr ? 'Fibres et sodium' : 'Fiber and sodium'}
            hint={
              fr
                ? 'Laissez un champ vide pour ne pas fixer de cible quotidienne.'
                : 'Leave a field blank to skip that daily target.'
            }
          >
            <View style={s.columns}>
              {field('fiberG', fr ? 'Fibres' : 'Fiber', 'g')}
              {field('sodiumMg', 'Sodium', 'mg')}
            </View>
          </GoalSection>
        )}
        {tab === 'activity' && (
          <>
            <GoalSection
              icon="dumbbell"
              title={fr ? 'Jour d’entraînement' : 'Training day'}
              hint={
                fr
                  ? 'Utilisez ± pour augmenter ou réduire vos objectifs habituels.'
                  : 'Use ± to increase or reduce your usual targets.'
              }
            >
              <View style={s.columns}>
                {field('trainingDayCaloriesDelta', 'Calories', 'kcal')}
              </View>
              <View style={s.columns}>
                {field(
                  'trainingDayCarbsDeltaG',
                  fr ? 'Glucides' : 'Carbs',
                  'g',
                )}
                {field(
                  'trainingDayProteinDeltaG',
                  fr ? 'Protéines' : 'Protein',
                  'g',
                )}
              </View>
            </GoalSection>
            <GoalSection icon="moon" title={fr ? 'Jour de repos' : 'Rest day'}>
              <View style={s.columns}>
                {field('restDayCaloriesDelta', 'Calories', 'kcal')}
                {field('restDayCarbsDeltaG', fr ? 'Glucides' : 'Carbs', 'g')}
              </View>
            </GoalSection>
            <GoalSection
              icon="flame"
              title={t('nutritionGoals.exerciseModeTitle')}
            >
              <GoalChoices
                label={
                  fr
                    ? 'Part ajoutée à votre objectif'
                    : 'Share added to your target'
                }
                options={exerciseCalorieModes.map((mode) => ({
                  value: mode,
                  label: t(`nutritionGoals.exerciseMode.${mode}`),
                  shortLabel: exerciseLabels[mode],
                }))}
                value={exerciseMode}
                onChange={setExerciseMode}
              />
              {exerciseMode === 'PERCENTAGE' && (
                <View style={s.columns}>
                  {field(
                    'exerciseCaloriePercent',
                    fr ? 'Part à ajouter' : 'Amount to add',
                    '%',
                  )}
                </View>
              )}
            </GoalSection>
          </>
        )}
        {tab === 'display' && (
          <>
            <GoalSection
              icon="utensils"
              title={fr ? 'Glucides' : 'Carbohydrates'}
            >
              <GoalChoices
                label={fr ? 'Valeur affichée' : 'Display as'}
                options={carbDisplayModes.map((mode) => ({
                  value: mode,
                  label: t(`nutritionGoals.carbDisplayMode.${mode}`),
                }))}
                value={carbs}
                onChange={setCarbs}
              />
              {carbs === 'NET_CARBS' && (
                <>
                  <GoalChoices
                    label={t('nutritionGoals.netCarbsRegionLabel')}
                    options={netCarbsRegions.map((rule) => ({
                      value: rule,
                      label: t(`nutritionGoals.netCarbsRegion.${rule}`),
                    }))}
                    value={region}
                    onChange={setRegion}
                  />
                  <Text style={[s.hint, { color: c.muted }]}>
                    {t(`nutritionGoals.netCarbsExplain.${region}`)}
                  </Text>
                </>
              )}
            </GoalSection>
            <GoalSection
              icon="chart-no-axes-column-increasing"
              title={fr ? 'Tableau de bord' : 'Dashboard'}
            >
              <GoalChoices
                label={fr ? 'Priorité nutritionnelle' : 'Nutrition focus'}
                options={nutritionDashboardModes.map((mode) => ({
                  value: mode,
                  label: t(`nutritionGoals.dashboardMode.${mode}`),
                }))}
                value={dashboard}
                onChange={setDashboard}
              />
            </GoalSection>
          </>
        )}
      </ScrollView>
      <Button title={t('nutritionGoals.applyOptions')} onPress={apply} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 2 },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    minHeight: 44,
    paddingVertical: 6,
  },
  tabLabel: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  scroll: { flexShrink: 1 },
  body: { paddingVertical: 6, gap: 20 },
  columns: { flexDirection: 'row', gap: 10 },
  hint: { fontSize: 13, lineHeight: 18 },
});
