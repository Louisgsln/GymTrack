import { formatMessage } from './formatMessage';
export const nutrientAnalyticsFr = {
  // Dashboard modes (§92)
  'nutrientAnalytics.mode.MACROS': 'Macros',
  'nutrientAnalytics.mode.BALANCED': 'Équilibré',
  'nutrientAnalytics.mode.HEART': 'Cœur',
  'nutrientAnalytics.mode.LOW_CARB': 'Faible en glucides',
  'nutrientAnalytics.mode.CUSTOM': 'Personnalisé',

  // Nutrient categories (§93)
  'nutrientAnalytics.category.ALL': 'Tous',
  'nutrientAnalytics.category.energy': 'Énergie',
  'nutrientAnalytics.category.macro': 'Macronutriments',
  'nutrientAnalytics.category.fat_breakdown': 'Détail des lipides',
  'nutrientAnalytics.category.mineral': 'Minéraux',
  'nutrientAnalytics.category.vitamin': 'Vitamines',

  // Canonical nutrient names (all 35 canonical keys + net_carbs)
  'nutrientAnalytics.nutrient.energy_kcal': 'Calories',
  'nutrientAnalytics.nutrient.energy_kj': 'Énergie (kJ)',
  'nutrientAnalytics.nutrient.protein': 'Protéines',
  'nutrientAnalytics.nutrient.carbohydrates': 'Glucides',
  'nutrientAnalytics.nutrient.net_carbs': 'Glucides nets',
  'nutrientAnalytics.nutrient.fat': 'Lipides',
  'nutrientAnalytics.nutrient.fiber': 'Fibres',
  'nutrientAnalytics.nutrient.sugars': 'Sucres',
  'nutrientAnalytics.nutrient.added_sugars': 'Sucres ajoutés',
  'nutrientAnalytics.nutrient.saturated_fat': 'Acides gras saturés',
  'nutrientAnalytics.nutrient.monounsaturated_fat':
    'Acides gras mono-insaturés',
  'nutrientAnalytics.nutrient.polyunsaturated_fat':
    'Acides gras poly-insaturés',
  'nutrientAnalytics.nutrient.trans_fat': 'Acides gras trans',
  'nutrientAnalytics.nutrient.sugar_alcohols': 'Polyols',
  'nutrientAnalytics.nutrient.cholesterol': 'Cholestérol',
  'nutrientAnalytics.nutrient.sodium': 'Sodium',
  'nutrientAnalytics.nutrient.salt': 'Sel',
  'nutrientAnalytics.nutrient.potassium': 'Potassium',
  'nutrientAnalytics.nutrient.calcium': 'Calcium',
  'nutrientAnalytics.nutrient.iron': 'Fer',
  'nutrientAnalytics.nutrient.magnesium': 'Magnésium',
  'nutrientAnalytics.nutrient.zinc': 'Zinc',
  'nutrientAnalytics.nutrient.phosphorus': 'Phosphore',
  'nutrientAnalytics.nutrient.vitamin_a': 'Vitamine A',
  'nutrientAnalytics.nutrient.vitamin_b1': 'Vitamine B1',
  'nutrientAnalytics.nutrient.vitamin_b2': 'Vitamine B2',
  'nutrientAnalytics.nutrient.vitamin_b3': 'Vitamine B3',
  'nutrientAnalytics.nutrient.vitamin_b5': 'Vitamine B5',
  'nutrientAnalytics.nutrient.vitamin_b6': 'Vitamine B6',
  'nutrientAnalytics.nutrient.vitamin_b7': 'Vitamine B7',
  'nutrientAnalytics.nutrient.vitamin_b9': 'Vitamine B9',
  'nutrientAnalytics.nutrient.vitamin_b12': 'Vitamine B12',
  'nutrientAnalytics.nutrient.vitamin_c': 'Vitamine C',
  'nutrientAnalytics.nutrient.vitamin_d': 'Vitamine D',
  'nutrientAnalytics.nutrient.vitamin_e': 'Vitamine E',
  'nutrientAnalytics.nutrient.vitamin_k': 'Vitamine K',

  // Shared formatting & data-honesty labels
  'nutrientAnalytics.common.dash': '—',
  'nutrientAnalytics.common.notProvided': 'Non renseigné',
  'nutrientAnalytics.common.partialCoverage': '{known}/{total} entrées',
  'nutrientAnalytics.common.partialNotice':
    'Données partielles : certains aliments enregistrés ne renseignent pas tous les nutriments.',
  'nutrientAnalytics.common.entriesCount': '{count} entrées',
  'nutrientAnalytics.common.entriesCount.one': '{count} entrée',

  // Nutrient Dashboard (§92)
  'nutrientAnalytics.dashboard.title': 'Tableau de bord nutritionnel',
  'nutrientAnalytics.dashboard.modeLabel': 'Affichage',
  'nutrientAnalytics.dashboard.consumed': 'Consommé',
  'nutrientAnalytics.dashboard.target': 'Objectif',
  'nutrientAnalytics.dashboard.remaining': 'Restant : {value}',
  'nutrientAnalytics.dashboard.overTarget':
    'Au-dessus de l’objectif : +{value}',
  'nutrientAnalytics.dashboard.percentOfGoal': '{percent} % de l’objectif',
  'nutrientAnalytics.dashboard.emptyDay':
    'Aucun aliment enregistré pour cette journée.',

  // Daily Nutrient View (§93)
  'nutrientAnalytics.daily.title': 'Détail des nutriments du jour',
  'nutrientAnalytics.daily.colNutrient': 'Nutriment',
  'nutrientAnalytics.daily.colConsumed': 'Consommé',
  'nutrientAnalytics.daily.colGoal': 'Objectif',
  'nutrientAnalytics.daily.colRemaining': 'Restant',
  'nutrientAnalytics.daily.colPercent': '%',
  'nutrientAnalytics.daily.categoryCoverage': '{known}/{total} renseignés',
  'nutrientAnalytics.daily.emptyDay':
    'Aucune donnée nutritionnelle enregistrée pour ce jour.',

  // Food Analysis (§94 — strictly neutral, factual, informative)
  'nutrientAnalytics.analysis.title': 'Analyse par aliment',
  'nutrientAnalytics.analysis.subtitle':
    'Principales sources enregistrées pour chaque nutriment.',
  'nutrientAnalytics.analysis.total': 'Total : {value}',
  'nutrientAnalytics.analysis.share': '{percent} %',
  'nutrientAnalytics.analysis.rank': '#{rank}',
  'nutrientAnalytics.analysis.occurrences': '{count}×',
  'nutrientAnalytics.analysis.emptyDay':
    'Enregistrez des aliments pour voir la répartition par source.',
  'nutrientAnalytics.analysis.unknownNutrient':
    'Aucune entrée enregistrée ne renseigne ce nutriment.',
  'nutrientAnalytics.analysis.zeroTotal':
    'Aucune contribution positive enregistrée pour ce nutriment.',

  // Macros by Meal (§95)
  'nutrientAnalytics.meals.title': 'Macros par repas',
  'nutrientAnalytics.meals.subtitle':
    'Répartition des calories et macronutriments sur la journée.',
  'nutrientAnalytics.meals.dailyTotal': 'Total du jour',
  'nutrientAnalytics.meals.dailyShare': '{percent} % du jour',
  'nutrientAnalytics.meals.unassigned': 'Autres / Non classé',
  'nutrientAnalytics.meals.emptyMeal': 'Aucun aliment enregistré',
  'nutrientAnalytics.meals.emptyDay':
    'Aucun aliment enregistré pour calculer la répartition par repas.',
  'nutrientAnalytics.meals.goalProgress':
    'Objectif repas : {consumed} / {target}',
  'nutrientAnalytics.meals.goalRemaining': 'Restant : {value}',
  'nutrientAnalytics.meals.goalOver': 'Au-dessus : +{value}',
  'nutrientAnalytics.meals.shortProtein': 'P',
  'nutrientAnalytics.meals.shortCarbs': 'G',
  'nutrientAnalytics.meals.shortFat': 'L',
  'nutrientAnalytics.meals.shortFiber': 'Fib',
} as const;

export type NutrientAnalyticsKey = keyof typeof nutrientAnalyticsFr;

export const nutrientAnalyticsEn: Record<NutrientAnalyticsKey, string> = {
  // Dashboard modes (§92)
  'nutrientAnalytics.mode.MACROS': 'Macros',
  'nutrientAnalytics.mode.BALANCED': 'Balanced',
  'nutrientAnalytics.mode.HEART': 'Heart',
  'nutrientAnalytics.mode.LOW_CARB': 'Low Carb',
  'nutrientAnalytics.mode.CUSTOM': 'Custom',

  // Nutrient categories (§93)
  'nutrientAnalytics.category.ALL': 'All',
  'nutrientAnalytics.category.energy': 'Energy',
  'nutrientAnalytics.category.macro': 'Macronutrients',
  'nutrientAnalytics.category.fat_breakdown': 'Fat breakdown',
  'nutrientAnalytics.category.mineral': 'Minerals',
  'nutrientAnalytics.category.vitamin': 'Vitamins',

  // Canonical nutrient names (all 35 canonical keys + net_carbs)
  'nutrientAnalytics.nutrient.energy_kcal': 'Calories',
  'nutrientAnalytics.nutrient.energy_kj': 'Energy (kJ)',
  'nutrientAnalytics.nutrient.protein': 'Protein',
  'nutrientAnalytics.nutrient.carbohydrates': 'Carbs',
  'nutrientAnalytics.nutrient.net_carbs': 'Net carbs',
  'nutrientAnalytics.nutrient.fat': 'Fat',
  'nutrientAnalytics.nutrient.fiber': 'Fiber',
  'nutrientAnalytics.nutrient.sugars': 'Sugar',
  'nutrientAnalytics.nutrient.added_sugars': 'Added sugars',
  'nutrientAnalytics.nutrient.saturated_fat': 'Saturated fat',
  'nutrientAnalytics.nutrient.monounsaturated_fat': 'Monounsaturated fat',
  'nutrientAnalytics.nutrient.polyunsaturated_fat': 'Polyunsaturated fat',
  'nutrientAnalytics.nutrient.trans_fat': 'Trans fat',
  'nutrientAnalytics.nutrient.sugar_alcohols': 'Sugar alcohols',
  'nutrientAnalytics.nutrient.cholesterol': 'Cholesterol',
  'nutrientAnalytics.nutrient.sodium': 'Sodium',
  'nutrientAnalytics.nutrient.salt': 'Salt',
  'nutrientAnalytics.nutrient.potassium': 'Potassium',
  'nutrientAnalytics.nutrient.calcium': 'Calcium',
  'nutrientAnalytics.nutrient.iron': 'Iron',
  'nutrientAnalytics.nutrient.magnesium': 'Magnesium',
  'nutrientAnalytics.nutrient.zinc': 'Zinc',
  'nutrientAnalytics.nutrient.phosphorus': 'Phosphorus',
  'nutrientAnalytics.nutrient.vitamin_a': 'Vitamin A',
  'nutrientAnalytics.nutrient.vitamin_b1': 'Vitamin B1',
  'nutrientAnalytics.nutrient.vitamin_b2': 'Vitamin B2',
  'nutrientAnalytics.nutrient.vitamin_b3': 'Vitamin B3',
  'nutrientAnalytics.nutrient.vitamin_b5': 'Vitamin B5',
  'nutrientAnalytics.nutrient.vitamin_b6': 'Vitamin B6',
  'nutrientAnalytics.nutrient.vitamin_b7': 'Vitamin B7',
  'nutrientAnalytics.nutrient.vitamin_b9': 'Vitamin B9',
  'nutrientAnalytics.nutrient.vitamin_b12': 'Vitamin B12',
  'nutrientAnalytics.nutrient.vitamin_c': 'Vitamin C',
  'nutrientAnalytics.nutrient.vitamin_d': 'Vitamin D',
  'nutrientAnalytics.nutrient.vitamin_e': 'Vitamin E',
  'nutrientAnalytics.nutrient.vitamin_k': 'Vitamin K',

  // Shared formatting & data-honesty labels
  'nutrientAnalytics.common.dash': '—',
  'nutrientAnalytics.common.notProvided': 'Not provided',
  'nutrientAnalytics.common.partialCoverage': '{known}/{total} entries',
  'nutrientAnalytics.common.partialNotice':
    'Partial data: some logged foods do not provide every nutrient.',
  'nutrientAnalytics.common.entriesCount': '{count} entries',
  'nutrientAnalytics.common.entriesCount.one': '{count} entry',

  // Nutrient Dashboard (§92)
  'nutrientAnalytics.dashboard.title': 'Nutrient dashboard',
  'nutrientAnalytics.dashboard.modeLabel': 'Display mode',
  'nutrientAnalytics.dashboard.consumed': 'Consumed',
  'nutrientAnalytics.dashboard.target': 'Target',
  'nutrientAnalytics.dashboard.remaining': 'Remaining: {value}',
  'nutrientAnalytics.dashboard.overTarget': 'Over target: +{value}',
  'nutrientAnalytics.dashboard.percentOfGoal': '{percent}% of target',
  'nutrientAnalytics.dashboard.emptyDay': 'No foods logged for this day.',

  // Daily Nutrient View (§93)
  'nutrientAnalytics.daily.title': 'Daily nutrient breakdown',
  'nutrientAnalytics.daily.colNutrient': 'Nutrient',
  'nutrientAnalytics.daily.colConsumed': 'Consumed',
  'nutrientAnalytics.daily.colGoal': 'Goal',
  'nutrientAnalytics.daily.colRemaining': 'Remaining',
  'nutrientAnalytics.daily.colPercent': '%',
  'nutrientAnalytics.daily.categoryCoverage': '{known}/{total} provided',
  'nutrientAnalytics.daily.emptyDay': 'No nutrient data recorded for this day.',

  // Food Analysis (§94 — strictly neutral, factual, informative)
  'nutrientAnalytics.analysis.title': 'Food analysis',
  'nutrientAnalytics.analysis.subtitle':
    'Top recorded contributors for each nutrient.',
  'nutrientAnalytics.analysis.total': 'Total: {value}',
  'nutrientAnalytics.analysis.share': '{percent}%',
  'nutrientAnalytics.analysis.rank': '#{rank}',
  'nutrientAnalytics.analysis.occurrences': '{count}×',
  'nutrientAnalytics.analysis.emptyDay':
    'Log foods to see how each source contributes.',
  'nutrientAnalytics.analysis.unknownNutrient':
    'None of the logged entries report this nutrient.',
  'nutrientAnalytics.analysis.zeroTotal':
    'No positive contributions recorded for this nutrient.',

  // Macros by Meal (§95)
  'nutrientAnalytics.meals.title': 'Macros by meal',
  'nutrientAnalytics.meals.subtitle':
    'How calories and macronutrients distribute across meals.',
  'nutrientAnalytics.meals.dailyTotal': 'Daily total',
  'nutrientAnalytics.meals.dailyShare': '{percent}% of day',
  'nutrientAnalytics.meals.unassigned': 'Other / Unassigned',
  'nutrientAnalytics.meals.emptyMeal': 'No foods logged',
  'nutrientAnalytics.meals.emptyDay':
    'No foods logged to break down macros by meal.',
  'nutrientAnalytics.meals.goalProgress': 'Meal goal: {consumed} / {target}',
  'nutrientAnalytics.meals.goalRemaining': 'Remaining: {value}',
  'nutrientAnalytics.meals.goalOver': 'Over: +{value}',
  'nutrientAnalytics.meals.shortProtein': 'P',
  'nutrientAnalytics.meals.shortCarbs': 'C',
  'nutrientAnalytics.meals.shortFat': 'F',
  'nutrientAnalytics.meals.shortFiber': 'Fib',
};

export function tNutrientAnalytics(
  locale: 'fr' | 'en',
  key: NutrientAnalyticsKey,
  params?: Record<string, string | number>,
): string {
  return formatMessage(
    locale === 'fr' ? nutrientAnalyticsFr : nutrientAnalyticsEn,
    key,
    locale,
    params,
  );
}

export function nutrientLabelKey(
  nutrientKey: string,
): NutrientAnalyticsKey | undefined {
  const candidate = `nutrientAnalytics.nutrient.${nutrientKey}`;
  if (candidate in nutrientAnalyticsFr) {
    return candidate as NutrientAnalyticsKey;
  }
  return undefined;
}
