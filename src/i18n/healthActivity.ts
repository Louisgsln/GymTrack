export const healthActivityFr = {
  // Water (§96–§97)
  'healthActivity.common.log': 'Historique du jour',
  'healthActivity.water.drank': 'Eau bue',
  'healthActivity.water.goal': 'Objectif quotidien',
  'healthActivity.water.log': 'Ajouter de l’eau',
  'healthActivity.water.amount': 'Quantité',
  'healthActivity.water.title': 'Hydratation',
  'healthActivity.water.progress': '{total} / {goal} ({percent}%)',
  'healthActivity.water.remaining': 'Encore {remaining}',
  'healthActivity.water.goalMet': 'Objectif atteint',
  'healthActivity.water.quickAdd': '+{amount}',
  'healthActivity.water.customLabel': 'Quantité personnalisée ({unit})',
  'healthActivity.water.customPlaceholder': 'ex. 350',
  'healthActivity.water.addButton': 'Ajouter',
  'healthActivity.water.unitLabel': 'Unité d’affichage',
  'healthActivity.water.unit.ml': 'ml',
  'healthActivity.water.unit.L': 'L',
  'healthActivity.water.unit.oz': 'oz',
  'healthActivity.water.recentLogs': 'Entrées récentes',
  'healthActivity.water.emptyLogs':
    'Aucune boisson enregistrée pour cette journée.',
  'healthActivity.water.deleteLog': 'Supprimer {amount}',
  'healthActivity.water.invalidAmount':
    'Saisissez une quantité strictement positive (max 20 000 ml).',
  'healthActivity.water.goalLabel': 'Objectif quotidien ({unit})',
  'healthActivity.water.editGoal': 'Modifier l’objectif',
  'healthActivity.water.saveGoal': 'Enregistrer l’objectif',
  'healthActivity.water.cancelGoal': 'Annuler',
  'healthActivity.water.invalidGoal':
    'Saisissez un objectif strictement positif (max 20 000 ml).',
  'healthActivity.water.actionError':
    'Impossible de mettre à jour votre hydratation pour le moment.',
  'healthActivity.common.delete': 'Supprimer',

  // Activity, Cardio, Steps & Calorie Adjustment (§98–§101)
  'healthActivity.activity.steps': 'Pas du jour',
  'healthActivity.activity.stepUnit': 'pas',
  'healthActivity.activity.addSteps': 'Ajouter des pas',
  'healthActivity.activity.time': 'Temps actif',
  'healthActivity.activity.energy': 'Calories actives',
  'healthActivity.activity.details': 'Détail des calories',
  'healthActivity.activity.add': 'Ajouter une activité',
  'healthActivity.activity.duration': 'Durée',
  'healthActivity.activity.distance': 'Distance',
  'healthActivity.activity.calories': 'Calories',
  'healthActivity.activity.optional': 'Facultatif',
  'healthActivity.activity.estimate': 'Estimer',
  'healthActivity.activity.empty': 'Aucune activité pour cette journée.',
  'healthActivity.activity.title': 'Activité & Cardio',
  'healthActivity.activity.logSectionTitle': 'Enregistrer une activité',
  'healthActivity.activity.typeLabel': 'Type d’activité',
  'healthActivity.activity.type.CARDIO': 'Cardio',
  'healthActivity.activity.type.WALKING': 'Marche',
  'healthActivity.activity.type.RUNNING': 'Course',
  'healthActivity.activity.type.CYCLING': 'Vélo',
  'healthActivity.activity.type.SWIMMING': 'Natation',
  'healthActivity.activity.type.HIIT': 'HIIT',
  'healthActivity.activity.type.SPORTS': 'Sports',
  'healthActivity.activity.type.OTHER': 'Autre',
  'healthActivity.activity.labelField': 'Nom de l’activité',
  'healthActivity.activity.labelPlaceholder': 'ex. Sortie footing 5 km',
  'healthActivity.activity.durationField': 'Durée (min)',
  'healthActivity.activity.distanceField': 'Distance (m, facultatif)',
  'healthActivity.activity.caloriesField': 'Calories (kcal)',
  'healthActivity.activity.estimateButton': 'Estimer (MET)',
  'healthActivity.activity.estimateHint':
    'Estimation de {kcal} kcal pour {weight} kg (MET {met}).',
  'healthActivity.activity.saveActivity': 'Enregistrer l’activité',
  'healthActivity.activity.invalidActivity':
    'Vérifiez le libellé, la durée (> 0 min) et les calories (>= 0).',
  'healthActivity.activity.stepsSectionTitle': 'Pas quotidiens (manuel)',
  'healthActivity.activity.stepsManualNotice':
    'Saisis ton total de pas pour cette journée. Il remplacera la saisie manuelle précédente.',
  'healthActivity.activity.stepsField': 'Nombre de pas',
  'healthActivity.activity.stepsPlaceholder': 'ex. 8500',
  'healthActivity.activity.saveSteps': 'Enregistrer les pas',
  'healthActivity.activity.invalidSteps':
    'Saisissez un entier entre 0 et 250 000 pas.',
  'healthActivity.activity.summaryTitle': 'Résumé du jour',
  'healthActivity.activity.summarySteps': 'Pas : {steps}',
  'healthActivity.activity.summaryMinutes': 'Minutes actives : {minutes} min',
  'healthActivity.activity.summaryRawCalories': 'Calories brutes',
  'healthActivity.activity.summaryDeduplicatedCalories': 'Sans les doublons',
  'healthActivity.activity.summaryAdjustmentBonus': 'Ajout à l’objectif',
  'healthActivity.activity.deduplicatedNotice':
    '{count} entrée(s) en double ignorée(s) pour éviter le double comptage.',
  'healthActivity.activity.dedupReason.DUPLICATE_ID': 'Identifiant identique',
  'healthActivity.activity.dedupReason.DUPLICATE_EXTERNAL_ID':
    'Même événement source',
  'healthActivity.activity.dedupReason.OVERLAPPING_WINDOW':
    'Créneau horaire chevauchant',
  'healthActivity.activity.dedupReason.SAME_DATE_DURATION_MATCH':
    'Durée/calories similaires le même jour',
  'healthActivity.activity.mode.OFF': 'Désactivé',
  'healthActivity.activity.mode.ADD_TO_GOAL': '100 % ajouté',
  'healthActivity.activity.mode.PERCENTAGE': '{percent} % ajouté',
  'healthActivity.activity.entriesTitle': 'Activités enregistrées',
  'healthActivity.activity.emptyEntries':
    'Aucune activité enregistrée aujourd’hui.',
  'healthActivity.activity.deleteActivity': 'Supprimer l’activité {label}',
  'healthActivity.activity.deleteSteps': 'Supprimer les pas ({steps})',
  'healthActivity.activity.actionError':
    'Impossible d’enregistrer cette modification pour le moment.',

  // Intermittent Fasting (§102, optional, non-medical)
  'healthActivity.fasting.title': 'Jeûne intermittent (facultatif)',
  'healthActivity.fasting.disclaimer':
    'Outil de minuterie facultatif et purement informatif. Ne constitue pas un avis médical ; demandez conseil à un professionnel de santé en cas de doute.',
  'healthActivity.fasting.acknowledge':
    'Je comprends que cet outil est non médical',
  'healthActivity.fasting.acknowledgeRequired':
    'Veuillez confirmer la mention non médicale avant d’activer le suivi du jeûne.',
  'healthActivity.fasting.toggleEnable': 'Activer le suivi du jeûne',
  'healthActivity.fasting.toggleDisable': 'Désactiver le suivi du jeûne',
  'healthActivity.fasting.protocolLabel': 'Protocole',
  'healthActivity.fasting.protocol.14_10': '14:10',
  'healthActivity.fasting.protocol.16_8': '16:8',
  'healthActivity.fasting.protocol.18_6': '18:6',
  'healthActivity.fasting.protocol.20_4': '20:4',
  'healthActivity.fasting.protocol.CUSTOM': 'Personnalisé',
  'healthActivity.fasting.savePlan': 'Enregistrer le protocole',
  'healthActivity.fasting.activeTitle': 'Jeûne en cours',
  'healthActivity.fasting.elapsed': 'Écoulé : {duration}',
  'healthActivity.fasting.remaining': 'Restant : {duration}',
  'healthActivity.fasting.targetReached': 'Objectif atteint ({percent}%)',
  'healthActivity.fasting.progressPercent': 'Progression : {percent}%',
  'healthActivity.fasting.startButton': 'Démarrer un jeûne',
  'healthActivity.fasting.completeButton': 'Terminer le jeûne',
  'healthActivity.fasting.cancelButton': 'Annuler le jeûne',
  'healthActivity.fasting.historyTitle': 'Historique des jeûnes',
  'healthActivity.fasting.emptyHistory': 'Aucun jeûne enregistré.',
  'healthActivity.fasting.status.ACTIVE': 'En cours',
  'healthActivity.fasting.status.COMPLETED': 'Terminé',
  'healthActivity.fasting.status.CANCELLED': 'Annulé',
  'healthActivity.fasting.saveBeforeStart':
    'Enregistrez d’abord le protocole pour débloquer le démarrage.',
  'healthActivity.fasting.saveError': 'Impossible d’enregistrer le protocole.',
  'healthActivity.fasting.startError': 'Impossible de démarrer le jeûne.',
  'healthActivity.fasting.endError': 'Impossible de terminer le jeûne.',
  'healthActivity.fasting.cancelError': 'Impossible d’annuler le jeûne.',
} as const;

export type HealthActivityKey = keyof typeof healthActivityFr;

export const healthActivityEn: Record<HealthActivityKey, string> = {
  // Water (§96–§97)
  'healthActivity.common.log': 'Daily log',
  'healthActivity.water.drank': 'Water intake',
  'healthActivity.water.goal': 'Daily goal',
  'healthActivity.water.log': 'Add water',
  'healthActivity.water.amount': 'Amount',
  'healthActivity.water.title': 'Hydration',
  'healthActivity.water.progress': '{total} / {goal} ({percent}%)',
  'healthActivity.water.remaining': 'Remaining: {remaining}',
  'healthActivity.water.goalMet': 'Goal reached',
  'healthActivity.water.quickAdd': '+{amount}',
  'healthActivity.water.customLabel': 'Custom amount ({unit})',
  'healthActivity.water.customPlaceholder': 'e.g. 350',
  'healthActivity.water.addButton': 'Add',
  'healthActivity.water.unitLabel': 'Display unit',
  'healthActivity.water.unit.ml': 'ml',
  'healthActivity.water.unit.L': 'L',
  'healthActivity.water.unit.oz': 'oz',
  'healthActivity.water.recentLogs': 'Recent logs',
  'healthActivity.water.emptyLogs': 'No water logged today.',
  'healthActivity.water.deleteLog': 'Delete {amount}',
  'healthActivity.water.invalidAmount':
    'Enter a strictly positive amount (max 20,000 ml).',
  'healthActivity.water.goalLabel': 'Daily goal ({unit})',
  'healthActivity.water.editGoal': 'Edit goal',
  'healthActivity.water.saveGoal': 'Save goal',
  'healthActivity.water.cancelGoal': 'Cancel',
  'healthActivity.water.invalidGoal':
    'Enter a strictly positive goal (max 20,000 ml).',
  'healthActivity.water.actionError':
    'Unable to update your hydration right now.',
  'healthActivity.common.delete': 'Delete',

  // Activity, Cardio, Steps & Calorie Adjustment (§98–§101)
  'healthActivity.activity.steps': 'Daily steps',
  'healthActivity.activity.stepUnit': 'steps',
  'healthActivity.activity.addSteps': 'Add steps',
  'healthActivity.activity.time': 'Active time',
  'healthActivity.activity.energy': 'Active calories',
  'healthActivity.activity.details': 'Calorie details',
  'healthActivity.activity.add': 'Add an activity',
  'healthActivity.activity.duration': 'Duration',
  'healthActivity.activity.distance': 'Distance',
  'healthActivity.activity.calories': 'Calories',
  'healthActivity.activity.optional': 'Optional',
  'healthActivity.activity.estimate': 'Estimate',
  'healthActivity.activity.empty':
    'No steps or activities logged for this day.',
  'healthActivity.activity.title': 'Activity & Cardio',
  'healthActivity.activity.logSectionTitle': 'Log an activity',
  'healthActivity.activity.typeLabel': 'Activity type',
  'healthActivity.activity.type.CARDIO': 'Cardio',
  'healthActivity.activity.type.WALKING': 'Walking',
  'healthActivity.activity.type.RUNNING': 'Running',
  'healthActivity.activity.type.CYCLING': 'Cycling',
  'healthActivity.activity.type.SWIMMING': 'Swimming',
  'healthActivity.activity.type.HIIT': 'HIIT',
  'healthActivity.activity.type.SPORTS': 'Sports',
  'healthActivity.activity.type.OTHER': 'Other',
  'healthActivity.activity.labelField': 'Activity name',
  'healthActivity.activity.labelPlaceholder': 'e.g. Easy 5K run',
  'healthActivity.activity.durationField': 'Duration (min)',
  'healthActivity.activity.distanceField': 'Distance (m, optional)',
  'healthActivity.activity.caloriesField': 'Calories (kcal)',
  'healthActivity.activity.estimateButton': 'Estimate (MET)',
  'healthActivity.activity.estimateHint':
    'Estimated {kcal} kcal at {weight} kg (MET {met}).',
  'healthActivity.activity.saveActivity': 'Save activity',
  'healthActivity.activity.invalidActivity':
    'Check the label, duration (> 0 min), and calories (>= 0).',
  'healthActivity.activity.stepsSectionTitle': 'Daily steps (manual)',
  'healthActivity.activity.stepsManualNotice':
    'Enter your total steps for the day. This will replace your previous manual entry.',
  'healthActivity.activity.stepsField': 'Step count',
  'healthActivity.activity.stepsPlaceholder': 'e.g. 8500',
  'healthActivity.activity.saveSteps': 'Save steps',
  'healthActivity.activity.invalidSteps':
    'Enter an integer between 0 and 250,000 steps.',
  'healthActivity.activity.summaryTitle': 'Daily summary',
  'healthActivity.activity.summarySteps': 'Steps: {steps}',
  'healthActivity.activity.summaryMinutes': 'Active minutes: {minutes} min',
  'healthActivity.activity.summaryRawCalories': 'Raw calories',
  'healthActivity.activity.summaryDeduplicatedCalories': 'Excluding duplicates',
  'healthActivity.activity.summaryAdjustmentBonus': 'Added to goal',
  'healthActivity.activity.deduplicatedNotice':
    '{count} overlapping or duplicate entry excluded to prevent double counting.',
  'healthActivity.activity.dedupReason.DUPLICATE_ID': 'Duplicate ID',
  'healthActivity.activity.dedupReason.DUPLICATE_EXTERNAL_ID':
    'Same source event',
  'healthActivity.activity.dedupReason.OVERLAPPING_WINDOW':
    'Overlapping time window',
  'healthActivity.activity.dedupReason.SAME_DATE_DURATION_MATCH':
    'Matching same-day duration/calories',
  'healthActivity.activity.mode.OFF': 'Off',
  'healthActivity.activity.mode.ADD_TO_GOAL': '100% added',
  'healthActivity.activity.mode.PERCENTAGE': '{percent}% added',
  'healthActivity.activity.entriesTitle': 'Logged activities',
  'healthActivity.activity.emptyEntries': 'No activities logged today.',
  'healthActivity.activity.deleteActivity': 'Delete activity {label}',
  'healthActivity.activity.deleteSteps': 'Delete steps ({steps})',
  'healthActivity.activity.actionError':
    'Unable to save this change right now.',

  // Intermittent Fasting (§102, optional, non-medical)
  'healthActivity.fasting.title': 'Intermittent fasting (optional)',
  'healthActivity.fasting.disclaimer':
    'Optional informational timer only. Not medical advice; consult a healthcare professional if unsure.',
  'healthActivity.fasting.acknowledge':
    'I understand this timer is non-medical',
  'healthActivity.fasting.acknowledgeRequired':
    'Please acknowledge the non-medical notice before enabling fasting tracking.',
  'healthActivity.fasting.toggleEnable': 'Enable fasting tracker',
  'healthActivity.fasting.toggleDisable': 'Disable fasting tracker',
  'healthActivity.fasting.protocolLabel': 'Protocol',
  'healthActivity.fasting.protocol.14_10': '14:10',
  'healthActivity.fasting.protocol.16_8': '16:8',
  'healthActivity.fasting.protocol.18_6': '18:6',
  'healthActivity.fasting.protocol.20_4': '20:4',
  'healthActivity.fasting.protocol.CUSTOM': 'Custom',
  'healthActivity.fasting.savePlan': 'Save protocol',
  'healthActivity.fasting.activeTitle': 'Active fast',
  'healthActivity.fasting.elapsed': 'Elapsed: {duration}',
  'healthActivity.fasting.remaining': 'Remaining: {duration}',
  'healthActivity.fasting.targetReached': 'Target reached ({percent}%)',
  'healthActivity.fasting.progressPercent': 'Progress: {percent}%',
  'healthActivity.fasting.startButton': 'Start fast',
  'healthActivity.fasting.completeButton': 'Complete fast',
  'healthActivity.fasting.cancelButton': 'Cancel fast',
  'healthActivity.fasting.historyTitle': 'Fasting history',
  'healthActivity.fasting.emptyHistory': 'No fasts recorded yet.',
  'healthActivity.fasting.status.ACTIVE': 'Active',
  'healthActivity.fasting.status.COMPLETED': 'Completed',
  'healthActivity.fasting.status.CANCELLED': 'Cancelled',
  'healthActivity.fasting.saveBeforeStart':
    'Save your protocol first to unlock starting a fast.',
  'healthActivity.fasting.saveError': 'Unable to save protocol.',
  'healthActivity.fasting.startError': 'Unable to start fast.',
  'healthActivity.fasting.endError': 'Unable to complete fast.',
  'healthActivity.fasting.cancelError': 'Unable to cancel fast.',
};

export function tHealthActivity(
  locale: 'fr' | 'en',
  key: HealthActivityKey,
  params?: Record<string, string | number>,
): string {
  const template =
    locale === 'fr' ? healthActivityFr[key] : healthActivityEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
