import { formatMessage } from './formatMessage';
export const progressFr = {
  // Shared
  'progress.common.dash': '—',
  'progress.common.save': 'Enregistrer',
  'progress.common.delete': 'Supprimer',
  'progress.common.confirm': 'Confirmer',
  'progress.common.cancel': 'Annuler',
  'progress.common.today': 'Aujourd’hui',
  'progress.common.yesterday': 'Hier',
  'progress.common.close': 'Fermer',
  'progress.common.noteOptional': 'Note (facultatif)',
  'progress.common.daysCount': '{count} j',
  'progress.common.period.7D': '7J',
  'progress.common.period.30D': '30J',
  'progress.common.period.90D': '90J',
  'progress.common.period.1Y': '1A',
  'progress.common.period.ALL': 'Tout',

  // Body Metrics (§103–§104)
  'progress.body.title': 'Poids & mensurations',
  'progress.body.weightSection': 'Suivi du poids',
  'progress.body.weightInput': 'Poids ({unit})',
  'progress.body.weightDate': 'Date de la pesée (AAAA-MM-JJ)',
  'progress.body.bodyFatInput': 'Masse grasse % (facultatif)',
  'progress.body.logWeight': 'Enregistrer le poids',
  'progress.body.invalidWeight':
    'Saisissez un poids valide (10 à 500 kg) et une masse grasse entre 1 et 75 %.',
  'progress.body.invalidDate': 'Format de date invalide (AAAA-MM-JJ).',
  'progress.body.saveError': 'Impossible d’enregistrer cette entrée.',
  'progress.body.latestWeight': 'Dernier poids',
  'progress.body.movingAvg7d': 'Moyenne mobile 7 jours',
  'progress.body.periodDelta': 'Variation sur la période',
  'progress.body.minMax': 'Min / Max',
  'progress.body.weightEmpty': 'Aucune pesée enregistrée sur cette période.',
  'progress.body.weightHistory': 'Historique du poids',
  'progress.body.olderWeights': 'Afficher les pesées précédentes',
  'progress.body.deleteWeightLabel': 'Supprimer la pesée du {date}',
  'progress.body.deleteWeightConfirmPrompt':
    'Confirmer la suppression de la pesée du {date} ?',
  'progress.body.measurementsSection': 'Mensurations',
  'progress.body.selectType': 'Type de mesure',
  'progress.body.customTypeTitle': 'Ajouter une mesure personnalisée',
  'progress.body.customTypeName': 'Nom de la mesure',
  'progress.body.customTypeUnit': 'Unité',
  'progress.body.createType': 'Créer le type',
  'progress.body.measurementValue': 'Valeur ({unit})',
  'progress.body.measurementDate': 'Date de la mesure (AAAA-MM-JJ)',
  'progress.body.logMeasurement': 'Enregistrer la mesure',
  'progress.body.invalidMeasurement':
    'Saisissez un nom ou une valeur numérique positive valide.',
  'progress.body.measurementHistory': 'Historique de la mesure',
  'progress.body.measurementEmpty': 'Aucune mesure enregistrée pour ce type.',
  'progress.body.deleteMeasurementLabel': 'Supprimer la mesure du {date}',
  'progress.body.deleteMeasurementConfirmPrompt':
    'Confirmer la suppression de la mesure du {date} ?',
  'progress.body.unit.cm': 'cm',
  'progress.body.unit.mm': 'mm',
  'progress.body.unit.percent': '%',
  'progress.body.unit.in': 'in',
  'progress.body.chart.title': 'Évolution — {label}',
  'progress.body.chart.latest': 'Dernière mesure',
  'progress.body.chart.deltaWindow': '{delta} sur {days} j',
  'progress.body.chart.deltaSinceStart': '{delta} depuis le début',
  'progress.body.chart.needTwo':
    'Ajoutez au moins 2 mesures sur la période pour afficher la courbe.',
  'progress.body.chart.periodEmpty': 'Aucune mesure sur cette période.',
  'progress.body.chart.periodLabel': 'Période mensurations {period}',

  // Caloric Adherence & Estimated TDEE (P3-09)
  'progress.tdee.title': 'Adhérence & TDEE estimé',
  'progress.tdee.adherence7d': 'Adhérence 7 j',
  'progress.tdee.adherence30d': 'Adhérence 30 j',
  'progress.tdee.withinTarget': '{percent} % dans ±10 %',
  'progress.tdee.avgKcal': 'Moy. {kcal} kcal/j',
  'progress.tdee.daysLogged': '{count}/{total} j loggés',
  'progress.tdee.noLogs': 'Aucun jour loggé',
  'progress.tdee.observedTdee': 'TDEE observé',
  'progress.tdee.weightTrend': 'Tendance poids 7 j',
  'progress.tdee.perWeek': '{delta}/sem.',
  'progress.tdee.goal.CUT': 'Sèche',
  'progress.tdee.goal.MAINTAIN': 'Maintien',
  'progress.tdee.goal.BULK': 'Prise de masse',
  'progress.tdee.suggestionTitle': 'Ajustement suggéré ({goal})',
  'progress.tdee.suggestionDelta': '{target} kcal/j ({delta} kcal)',
  'progress.tdee.suggestionInitial': 'Cible suggérée : {target} kcal/j',
  'progress.tdee.suggestionKeep': 'Objectif aligné ({target} kcal/j)',
  'progress.tdee.cappedStep': 'Ajustement borné à ±250 kcal/sem.',
  'progress.tdee.clampedFloor': 'Plancher sécurité appliqué ({floor} kcal)',
  'progress.tdee.applyGoal': 'Appliquer l’objectif',
  'progress.tdee.appliedNotice': 'Objectif appliqué : {kcal} kcal/j',
  'progress.tdee.openGoalSettings': 'Configurer les objectifs',
  'progress.tdee.insufficientData':
    'Minimum 14 jours de journal et 4 pesées sur 30 j requis pour estimer le TDEE ({days}/14 j · {weights}/4 pesées).',
  'progress.tdee.disclaimer': 'Estimation informative — non médical',

  // Progress Overview (§107)
  'progress.overview.title': 'Vue d’ensemble des progrès',
  'progress.overview.periodLabel': 'Période',
  'progress.overview.weightCardTitle': 'Tendance du poids',
  'progress.overview.trainingCardTitle': 'Entraînement',
  'progress.overview.workoutsCount': '{count} séances terminées',
  'progress.overview.workoutsCount.one': '{count} séance terminée',
  'progress.overview.volumeTotal': 'Volume : {volume} kg',
  'progress.overview.nutritionAvg': 'Moyenne nutrition : {kcal} kcal / j',
  'progress.overview.proteinAvg': 'Protéines : {protein} g / j',
  'progress.overview.adherence': '{percent} % de l’objectif',
  'progress.overview.waterAvg': 'Hydratation moyenne : {ml} ml / j',
  'progress.overview.noData': 'Aucune donnée sur cette période.',
  'progress.overview.menu.activity': 'Activité & cardio',
  'progress.overview.menu.fasting': 'Jeûne intermittent',
  'progress.overview.menu.photos': 'Photos privées',
  'progress.overview.menu.medication': 'Suivi GLP-1 & traitement',

  // Streaks (§111)
  'progress.streaks.title': 'Séries de régularité',
  'progress.streaks.logging': 'Journal alimentaire',
  'progress.streaks.training': 'Entraînement',
  'progress.streaks.water': 'Objectif hydratation',
  'progress.streaks.completion': 'Journées clôturées',
  'progress.streaks.current': 'Actuelle : {count} j',
  'progress.streaks.longest': 'Record : {count} j',

  // Weekly Digest (§108)
  'progress.digest.title': 'Bilan hebdomadaire',
  'progress.digest.range': 'Du {start} au {end}',
  'progress.digest.daysLogged': 'Jours renseignés : {count}/7',
  'progress.digest.daysCompleted': 'Jours clôturés : {count}/7',
  'progress.digest.avgCalories': 'Calories moyennes : {kcal} kcal',
  'progress.digest.avgMacros': 'P {protein}g · G {carbs}g · L {fat}g',
  'progress.digest.workouts': 'Séances : {count} ({volume} kg)',
  'progress.digest.waterTotal': 'Eau totale : {ml} ml',
  'progress.digest.waterAvg': 'Moyenne eau : {ml} ml / j',
  'progress.digest.weightChange': 'Poids : {start} -> {end} ({delta})',
  'progress.digest.highlight.WORKOUTS_COMPLETED':
    '{value} séances terminées cette semaine',
  'progress.digest.highlight.WORKOUTS_COMPLETED.one':
    '{value} séance terminée cette semaine',
  'progress.digest.highlight.DAYS_LOGGED':
    '{value} jours renseignés au journal',
  'progress.digest.highlight.DAYS_LOGGED.one':
    '{value} jour renseigné au journal',
  'progress.digest.highlight.DAYS_COMPLETED': '{value} journées clôturées',
  'progress.digest.highlight.DAYS_COMPLETED.one': '{value} journée clôturée',
  'progress.digest.highlight.HYDRATION_AVERAGE':
    'Moyenne d’hydratation : {value} ml / jour',
  'progress.digest.highlight.WEIGHT_CHANGE':
    'Évolution du poids sur 7 jours : {value} kg',

  // Neutral Food Group Insights (§109)
  'progress.foodGroups.title': 'Répartition par profil alimentaire',
  'progress.foodGroups.subtitle':
    'Vue factuelle et neutre des entrées enregistrées, sans jugement.',
  'progress.foodGroups.empty':
    'Enregistrez des aliments pour voir la répartition par catégorie.',
  'progress.foodGroups.summary':
    '{count} entrées · {kcal} kcal ({share} %) · {protein} g prot.',
  'progress.foodGroups.summary.one':
    '{count} entrée · {kcal} kcal ({share} %) · {protein} g prot.',
  'progress.foodGroups.category.PROTEIN_RICH': 'Riche en protéines',
  'progress.foodGroups.category.FIBER_RICH': 'Riche en fibres',
  'progress.foodGroups.category.CUSTOM_FOOD': 'Aliments personnalisés',
  'progress.foodGroups.category.WHOLE_STANDARD':
    'Aliments standards / catalogue',
  'progress.foodGroups.category.QUICK_ENTRY': 'Ajouts rapides',
  'progress.foodGroups.category.PACKAGED_MIXED': 'Produits emballés / mixtes',

  // Logging Reminders (§112)
  'progress.reminders.title': 'Rappels de suivi',
  'progress.reminders.enable': 'Activer les rappels',
  'progress.reminders.disable': 'Désactiver les rappels',
  'progress.reminders.breakfast': 'Petit-déjeuner (HH:MM)',
  'progress.reminders.lunch': 'Déjeuner (HH:MM)',
  'progress.reminders.dinner': 'Dîner (HH:MM)',
  'progress.reminders.weighIn': 'Pesée (HH:MM)',
  'progress.reminders.quietStart': 'Heures calmes — début (HH:MM)',
  'progress.reminders.quietEnd': 'Heures calmes — fin (HH:MM)',
  'progress.reminders.save': 'Enregistrer les rappels',
  'progress.reminders.saved': 'Rappels enregistrés.',
  'progress.reminders.invalidTime':
    'Utilisez le format 24h HH:MM (ex. 08:30) pour chaque horaire renseigné.',
  'progress.reminders.status.off': 'Rappels désactivés.',
  'progress.reminders.status.ready':
    'Autorisations accordées ; configurez au moins un horaire actif.',
  'progress.reminders.status.scheduled':
    'Rappels quotidiens programmés hors heures calmes.',
  'progress.reminders.status.denied':
    'Autorisation de notification refusée : aucun rappel système programmé.',
  'progress.reminders.status.unavailable':
    'Préférences enregistrées localement ; notifications système indisponibles sur cet environnement.',
  'progress.reminders.status.error':
    'Impossible de synchroniser les rappels système. Réessayez.',

  // Complete Day Modal (§110)
  'progress.completeDay.title': 'Clôturer la journée',
  'progress.completeDay.dateLabel': 'Journée du {date}',
  'progress.completeDay.caloriesTotal': 'Énergie enregistrée : {kcal} kcal',
  'progress.completeDay.caloriesWithGoal':
    'Énergie enregistrée : {kcal} / {goal} kcal',
  'progress.completeDay.completedBadge': 'Journée marquée comme terminée',
  'progress.completeDay.lowIntakeNotice':
    'Vérification de complétude : le total enregistré est inférieur à 800 kcal. Vérifiez si tous vos repas ont été saisis, ou clôturez la journée telle quelle.',
  'progress.completeDay.confirmButton': 'Clôturer la journée',
  'progress.completeDay.reopenButton': 'Rouvrir la journée',
} as const;

export type ProgressKey = keyof typeof progressFr;

export const progressEn: Record<ProgressKey, string> = {
  // Shared
  'progress.common.dash': '—',
  'progress.common.save': 'Save',
  'progress.common.delete': 'Delete',
  'progress.common.confirm': 'Confirm',
  'progress.common.cancel': 'Cancel',
  'progress.common.today': 'Today',
  'progress.common.yesterday': 'Yesterday',
  'progress.common.close': 'Close',
  'progress.common.noteOptional': 'Note (optional)',
  'progress.common.daysCount': '{count}d',
  'progress.common.period.7D': '7D',
  'progress.common.period.30D': '30D',
  'progress.common.period.90D': '90D',
  'progress.common.period.1Y': '1Y',
  'progress.common.period.ALL': 'All',

  // Body Metrics (§103–§104)
  'progress.body.title': 'Weight & measurements',
  'progress.body.weightSection': 'Weight tracking',
  'progress.body.weightInput': 'Weight ({unit})',
  'progress.body.weightDate': 'Weigh-in date (YYYY-MM-DD)',
  'progress.body.bodyFatInput': 'Body fat % (optional)',
  'progress.body.logWeight': 'Log weight',
  'progress.body.invalidWeight':
    'Enter a valid weight (10 to 500 kg) and optional body fat between 1 and 75%.',
  'progress.body.invalidDate': 'Invalid date format (YYYY-MM-DD).',
  'progress.body.saveError': 'Unable to save this entry.',
  'progress.body.latestWeight': 'Latest weight',
  'progress.body.movingAvg7d': '7-day moving average',
  'progress.body.periodDelta': 'Period change',
  'progress.body.minMax': 'Min / Max',
  'progress.body.weightEmpty': 'No weigh-ins logged in this period.',
  'progress.body.weightHistory': 'Weight history',
  'progress.body.olderWeights': 'Show older weigh-ins',
  'progress.body.deleteWeightLabel': 'Delete weight entry from {date}',
  'progress.body.deleteWeightConfirmPrompt':
    'Confirm deleting weight entry from {date}?',
  'progress.body.measurementsSection': 'Body measurements',
  'progress.body.selectType': 'Measurement type',
  'progress.body.customTypeTitle': 'Create custom measurement',
  'progress.body.customTypeName': 'Measurement name',
  'progress.body.customTypeUnit': 'Unit',
  'progress.body.createType': 'Create type',
  'progress.body.measurementValue': 'Value ({unit})',
  'progress.body.measurementDate': 'Measurement date (YYYY-MM-DD)',
  'progress.body.logMeasurement': 'Log measurement',
  'progress.body.invalidMeasurement':
    'Enter a valid name or positive numeric value.',
  'progress.body.measurementHistory': 'Measurement history',
  'progress.body.measurementEmpty': 'No entries logged for this measurement.',
  'progress.body.deleteMeasurementLabel':
    'Delete measurement entry from {date}',
  'progress.body.deleteMeasurementConfirmPrompt':
    'Confirm deleting measurement entry from {date}?',
  'progress.body.unit.cm': 'cm',
  'progress.body.unit.mm': 'mm',
  'progress.body.unit.percent': '%',
  'progress.body.unit.in': 'in',
  'progress.body.chart.title': 'Trend — {label}',
  'progress.body.chart.latest': 'Latest',
  'progress.body.chart.deltaWindow': '{delta} over {days}d',
  'progress.body.chart.deltaSinceStart': '{delta} since start',
  'progress.body.chart.needTwo':
    'Log at least 2 entries in this period to display the trend chart.',
  'progress.body.chart.periodEmpty': 'No entries in this period.',
  'progress.body.chart.periodLabel': 'Measurement period {period}',

  // Caloric Adherence & Estimated TDEE (P3-09)
  'progress.tdee.title': 'Adherence & estimated TDEE',
  'progress.tdee.adherence7d': '7d adherence',
  'progress.tdee.adherence30d': '30d adherence',
  'progress.tdee.withinTarget': '{percent}% within ±10%',
  'progress.tdee.avgKcal': 'Avg {kcal} kcal/day',
  'progress.tdee.daysLogged': '{count}/{total}d logged',
  'progress.tdee.noLogs': 'No logged days',
  'progress.tdee.observedTdee': 'Observed TDEE',
  'progress.tdee.weightTrend': '7d weight trend',
  'progress.tdee.perWeek': '{delta}/wk',
  'progress.tdee.goal.CUT': 'Cut',
  'progress.tdee.goal.MAINTAIN': 'Maintain',
  'progress.tdee.goal.BULK': 'Bulk',
  'progress.tdee.suggestionTitle': 'Suggested adjustment ({goal})',
  'progress.tdee.suggestionDelta': '{target} kcal/day ({delta} kcal)',
  'progress.tdee.suggestionInitial': 'Suggested target: {target} kcal/day',
  'progress.tdee.suggestionKeep': 'Target on track ({target} kcal/day)',
  'progress.tdee.cappedStep': 'Capped at ±250 kcal/wk for safety',
  'progress.tdee.clampedFloor': 'Safety floor applied ({floor} kcal)',
  'progress.tdee.applyGoal': 'Apply goal',
  'progress.tdee.appliedNotice': 'Goal updated: {kcal} kcal/day',
  'progress.tdee.openGoalSettings': 'Goal settings',
  'progress.tdee.insufficientData':
    'At least 14 logged nutrition days and 4 weigh-ins over 30d are needed to estimate TDEE ({days}/14d · {weights}/4 weigh-ins).',
  'progress.tdee.disclaimer': 'Informational estimate — not medical advice',

  // Progress Overview (§107)
  'progress.overview.title': 'Progress overview',
  'progress.overview.periodLabel': 'Period',
  'progress.overview.weightCardTitle': 'Weight trend',
  'progress.overview.trainingCardTitle': 'Training',
  'progress.overview.workoutsCount': '{count} completed workouts',
  'progress.overview.workoutsCount.one': '{count} completed workout',
  'progress.overview.volumeTotal': 'Volume: {volume} kg',
  'progress.overview.nutritionAvg': 'Nutrition average: {kcal} kcal / day',
  'progress.overview.proteinAvg': 'Protein: {protein} g / day',
  'progress.overview.adherence': '{percent}% of goal',
  'progress.overview.waterAvg': 'Average hydration: {ml} ml / day',
  'progress.overview.noData': 'No data recorded for this period.',
  'progress.overview.menu.activity': 'Activity & cardio',
  'progress.overview.menu.fasting': 'Intermittent fasting',
  'progress.overview.menu.photos': 'Private photos',
  'progress.overview.menu.medication': 'GLP-1 & medication tracking',

  // Streaks (§111)
  'progress.streaks.title': 'Consistency streaks',
  'progress.streaks.logging': 'Food logging',
  'progress.streaks.training': 'Training',
  'progress.streaks.water': 'Hydration goal',
  'progress.streaks.completion': 'Completed days',
  'progress.streaks.current': 'Current: {count}d',
  'progress.streaks.longest': 'Best: {count}d',

  // Weekly Digest (§108)
  'progress.digest.title': 'Weekly digest',
  'progress.digest.range': '{start} to {end}',
  'progress.digest.daysLogged': 'Days logged: {count}/7',
  'progress.digest.daysCompleted': 'Days completed: {count}/7',
  'progress.digest.avgCalories': 'Average calories: {kcal} kcal',
  'progress.digest.avgMacros': 'P {protein}g · C {carbs}g · F {fat}g',
  'progress.digest.workouts': 'Workouts: {count} ({volume} kg)',
  'progress.digest.waterTotal': 'Total water: {ml} ml',
  'progress.digest.waterAvg': 'Average water: {ml} ml / day',
  'progress.digest.weightChange': 'Weight: {start} -> {end} ({delta})',
  'progress.digest.highlight.WORKOUTS_COMPLETED':
    '{value} workouts completed this week',
  'progress.digest.highlight.WORKOUTS_COMPLETED.one':
    '{value} workout completed this week',
  'progress.digest.highlight.DAYS_LOGGED': '{value} days logged in diary',
  'progress.digest.highlight.DAYS_LOGGED.one': '{value} day logged in diary',
  'progress.digest.highlight.DAYS_COMPLETED': '{value} days completed',
  'progress.digest.highlight.DAYS_COMPLETED.one': '{value} day completed',
  'progress.digest.highlight.HYDRATION_AVERAGE':
    'Hydration average: {value} ml / day',
  'progress.digest.highlight.WEIGHT_CHANGE': '7-day weight change: {value} kg',

  // Neutral Food Group Insights (§109)
  'progress.foodGroups.title': 'Food profile breakdown',
  'progress.foodGroups.subtitle':
    'Neutral, factual breakdown of logged entries without judgment.',
  'progress.foodGroups.empty': 'Log foods to view your category breakdown.',
  'progress.foodGroups.summary':
    '{count} entries · {kcal} kcal ({share}%) · {protein} g protein',
  'progress.foodGroups.summary.one':
    '{count} entry · {kcal} kcal ({share}%) · {protein} g protein',
  'progress.foodGroups.category.PROTEIN_RICH': 'Protein-rich',
  'progress.foodGroups.category.FIBER_RICH': 'Fiber-rich',
  'progress.foodGroups.category.CUSTOM_FOOD': 'Custom foods',
  'progress.foodGroups.category.WHOLE_STANDARD': 'Standard / catalog foods',
  'progress.foodGroups.category.QUICK_ENTRY': 'Quick entries',
  'progress.foodGroups.category.PACKAGED_MIXED': 'Packaged / mixed foods',

  // Logging Reminders (§112)
  'progress.reminders.title': 'Logging reminders',
  'progress.reminders.enable': 'Enable reminders',
  'progress.reminders.disable': 'Disable reminders',
  'progress.reminders.breakfast': 'Breakfast (HH:MM)',
  'progress.reminders.lunch': 'Lunch (HH:MM)',
  'progress.reminders.dinner': 'Dinner (HH:MM)',
  'progress.reminders.weighIn': 'Weigh-in (HH:MM)',
  'progress.reminders.quietStart': 'Quiet hours start (HH:MM)',
  'progress.reminders.quietEnd': 'Quiet hours end (HH:MM)',
  'progress.reminders.save': 'Save reminders',
  'progress.reminders.saved': 'Reminders saved.',
  'progress.reminders.invalidTime':
    'Use 24-hour HH:MM format (e.g. 08:30) for each filled time.',
  'progress.reminders.status.off': 'Reminders are off.',
  'progress.reminders.status.ready':
    'Permissions granted; set at least one active time.',
  'progress.reminders.status.scheduled':
    'Daily reminders scheduled outside quiet hours.',
  'progress.reminders.status.denied':
    'Notification permission denied: no OS reminders are scheduled.',
  'progress.reminders.status.unavailable':
    'Preferences saved locally; native OS reminders are unavailable in this environment.',
  'progress.reminders.status.error':
    'Could not synchronize OS reminders. Please try again.',

  // Complete Day Modal (§110)
  'progress.completeDay.title': 'Complete day',
  'progress.completeDay.dateLabel': 'Diary day {date}',
  'progress.completeDay.caloriesTotal': 'Recorded energy: {kcal} kcal',
  'progress.completeDay.caloriesWithGoal':
    'Recorded energy: {kcal} / {goal} kcal',
  'progress.completeDay.completedBadge': 'Day marked as completed',
  'progress.completeDay.lowIntakeNotice':
    'Completeness check: recorded intake is under 800 kcal. Double-check that all intended meals are logged, or complete the day as recorded.',
  'progress.completeDay.confirmButton': 'Complete day',
  'progress.completeDay.reopenButton': 'Reopen day',
};

export function tProgress(
  locale: 'fr' | 'en',
  key: ProgressKey,
  params?: Record<string, string | number>,
): string {
  return formatMessage(
    locale === 'fr' ? progressFr : progressEn,
    key,
    locale,
    params,
  );
}
