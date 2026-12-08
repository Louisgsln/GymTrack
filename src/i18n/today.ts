import { formatMessage } from './formatMessage';
export const todayFr = {
  // Header & status (§12)
  'today.title': 'Aujourd’hui',
  'today.subtitle': 'Vue d’ensemble de votre journée',
  'today.dayType.TRAINING': 'Jour d’entraînement',
  'today.dayType.REST': 'Jour de repos',
  'today.dayType.CUSTOM': 'Personnalisé',
  'today.status.completed': 'Journée terminée',
  'today.status.open': 'En cours',
  'today.offlineBanner':
    'Mode hors ligne · données enregistrées sur cet appareil',
  'today.quickAddButton': 'Actions rapides',
  'today.quickAddPlus': '+',
  'today.header.options': 'Options de l’accueil',
  'today.header.notifications': 'Notifications',
  'today.header.notificationsUnread': 'Notifications ({count} non lues)',

  // Training card (§12)
  'today.training.title': 'Entraînement',
  'today.training.activeBadge': 'Séance en cours',
  'today.training.activeProgress': '{exercises} · {sets}',
  'today.training.exerciseCount': '{count} exercices',
  'today.training.exerciseCount.one': '{count} exercice',
  'today.training.setCount': '{count} séries validées',
  'today.training.setCount.one': '{count} série validée',
  'today.training.resumeCta': 'Reprendre la séance',
  'today.training.startCta': 'Démarrer une séance',
  'today.training.routinesCta': 'Routines',
  'today.training.completedCount': '{count} séances terminées aujourd’hui',
  'today.training.completedCount.one': '{count} séance terminée aujourd’hui',
  'today.training.emptyState': 'Aucune séance enregistrée aujourd’hui.',

  // Nutrition card (§12)
  'today.nutrition.title': 'Nutrition',
  'today.nutrition.caloriesLabel': 'Calories',
  'today.nutrition.consumedOfGoal': '{consumed} / {goal} kcal',
  'today.nutrition.consumedOnly': '{consumed} kcal',
  'today.nutrition.remaining': '{value} kcal restantes',
  'today.nutrition.overGoal': '+{value} kcal au-dessus de l’objectif',
  'today.nutrition.noGoal': 'Aucun objectif configuré',
  'today.nutrition.emptyState': 'Aucun aliment enregistré aujourd’hui.',
  'today.nutrition.entriesCount': '{count} entrées',
  'today.nutrition.entriesCount.one': '{count} entrée',
  'today.nutrition.protein': 'Protéines',
  'today.nutrition.carbs': 'Glucides',
  'today.nutrition.fat': 'Lipides',
  'today.nutrition.macroWithGoal': '{consumed} / {goal} g',
  'today.nutrition.macroOnly': '{consumed} g',
  'today.nutrition.openDiary': 'Ouvrir le journal',
  'today.nutrition.logFood': 'Ajouter un aliment',
  'today.nutrition.goalsAnalytics': 'Objectifs & Analytique',

  // Hydration & Activity strip (§12)
  'today.hydration.title': 'Hydratation',
  'today.hydration.progress': '{total} / {goal} ml ({percent} %)',
  'today.hydration.totalOnly': '{total} ml',
  'today.hydration.noGoal': 'Objectif hydrique non défini',
  'today.hydration.add250': '+250 ml',
  'today.hydration.add500': '+500 ml',
  'today.activity.title': 'Activité',
  'today.activity.steps': '{steps} pas',
  'today.activity.noSteps': 'Aucun pas enregistré',
  'today.activity.exerciseCalories': '{calories} kcal actives (dédupliquées)',
  'today.activity.activityCount': '{count} activité(s)',
  'today.activity.emptyState': 'Aucune activité enregistrée aujourd’hui.',
  'today.activity.logActivity': 'Ajouter une activité',

  // Fasting & Streaks card (§12)
  'today.fasting.title': 'Jeûne en cours',
  'today.fasting.protocol': 'Protocole {protocol}',
  'today.fasting.protocol.16_8': '16:8',
  'today.fasting.protocol.18_6': '18:6',
  'today.fasting.protocol.14_10': '14:10',
  'today.fasting.protocol.20_4': '20:4',
  'today.fasting.protocol.CUSTOM': 'Personnalisé',
  'today.fasting.elapsed': 'Écoulé : {duration}',
  'today.fasting.remaining': 'Restant : {duration}',
  'today.fasting.percent': '{percent} %',
  'today.streaks.title': 'Régularité & Bilan',
  'today.streaks.nutrition': 'Nutrition',
  'today.streaks.training': 'Entraînement',
  'today.streaks.water': 'Hydratation',
  'today.streaks.completion': 'Jours validés',
  'today.streaks.days': '{count} j',
  'today.streaks.completeDayCta': 'Terminer la journée',
  'today.streaks.reopenDayCta': 'Rouvrir la journée',
  'today.streaks.viewProgressCta': 'Voir la progression',

  // Contextual Quick Action Sheet (§9)
  'today.quickSheet.title': 'Action rapide',
  'today.quickSheet.subtitle': 'Choisissez ce que vous souhaitez enregistrer.',
  'today.quickSheet.close': 'Fermer',
  'today.quickAction.RESUME_WORKOUT.label': 'Reprendre la séance',
  'today.quickAction.RESUME_WORKOUT.subtitle':
    'Continuer « {title} » ({sets} série(s))',
  'today.quickAction.START_WORKOUT.label': 'Démarrer une séance',
  'today.quickAction.START_WORKOUT.subtitle':
    'Lancer un nouvel entraînement ou une routine',
  'today.quickAction.LOG_FOOD.label': 'Ajouter un aliment',
  'today.quickAction.LOG_FOOD.subtitle':
    'Rechercher ou scanner un aliment dans le journal',
  'today.quickAction.QUICK_ADD.label': 'Ajout rapide (macros)',
  'today.quickAction.QUICK_ADD.subtitle':
    'Saisir directement calories et macronutriments',
  'today.quickAction.LOG_WATER.label': 'Ajouter de l’eau',
  'today.quickAction.LOG_WATER.subtitle': 'Enregistrer une prise hydrique',
  'today.quickAction.LOG_WEIGHT.label': 'Enregistrer le poids',
  'today.quickAction.LOG_WEIGHT.subtitle':
    'Saisir une pesée ou une mesure corporelle',
  'today.quickAction.LOG_ACTIVITY.label': 'Ajouter une activité',
  'today.quickAction.LOG_ACTIVITY.subtitle':
    'Cardio, marche, sport ou pas manuels',
  'today.quickAction.COMPLETE_DAY.label': 'Terminer la journée',
  'today.quickAction.COMPLETE_DAY.subtitle':
    'Clôturer le suivi nutritionnel d’aujourd’hui',
  'today.quickAction.REOPEN_DAY.label': 'Rouvrir la journée',
  'today.quickAction.REOPEN_DAY.subtitle':
    'Modifier le bilan journalier déjà validé',
} as const;

export type TodayMessageKey = keyof typeof todayFr;

export const todayEn: Record<TodayMessageKey, string> = {
  // Header & status (§12)
  'today.title': 'Today',
  'today.subtitle': 'Your daily overview',
  'today.dayType.TRAINING': 'Training Day',
  'today.dayType.REST': 'Rest Day',
  'today.dayType.CUSTOM': 'Custom',
  'today.status.completed': 'Day completed',
  'today.status.open': 'In progress',
  'today.offlineBanner': 'Offline mode · data saved on this device',
  'today.quickAddButton': 'Quick actions',
  'today.quickAddPlus': '+',
  'today.header.options': 'Home options',
  'today.header.notifications': 'Notifications',
  'today.header.notificationsUnread': 'Notifications ({count} unread)',

  // Training card (§12)
  'today.training.title': 'Training',
  'today.training.activeBadge': 'Active workout',
  'today.training.activeProgress': '{exercises} · {sets}',
  'today.training.exerciseCount': '{count} exercises',
  'today.training.exerciseCount.one': '{count} exercise',
  'today.training.setCount': '{count} completed sets',
  'today.training.setCount.one': '{count} completed set',
  'today.training.resumeCta': 'Resume workout',
  'today.training.startCta': 'Start workout',
  'today.training.routinesCta': 'Routines',
  'today.training.completedCount': '{count} workouts completed today',
  'today.training.completedCount.one': '{count} workout completed today',
  'today.training.emptyState': 'No workouts logged today.',

  // Nutrition card (§12)
  'today.nutrition.title': 'Nutrition',
  'today.nutrition.caloriesLabel': 'Calories',
  'today.nutrition.consumedOfGoal': '{consumed} / {goal} kcal',
  'today.nutrition.consumedOnly': '{consumed} kcal',
  'today.nutrition.remaining': '{value} kcal remaining',
  'today.nutrition.overGoal': '+{value} kcal over goal',
  'today.nutrition.noGoal': 'No goal configured',
  'today.nutrition.emptyState': 'No foods logged today.',
  'today.nutrition.entriesCount': '{count} entries',
  'today.nutrition.entriesCount.one': '{count} entry',
  'today.nutrition.protein': 'Protein',
  'today.nutrition.carbs': 'Carbs',
  'today.nutrition.fat': 'Fat',
  'today.nutrition.macroWithGoal': '{consumed} / {goal} g',
  'today.nutrition.macroOnly': '{consumed} g',
  'today.nutrition.openDiary': 'Open Diary',
  'today.nutrition.logFood': 'Log Food',
  'today.nutrition.goalsAnalytics': 'Goals & Analytics',

  // Hydration & Activity strip (§12)
  'today.hydration.title': 'Hydration',
  'today.hydration.progress': '{total} / {goal} ml ({percent}%)',
  'today.hydration.totalOnly': '{total} ml',
  'today.hydration.noGoal': 'Water goal not set',
  'today.hydration.add250': '+250 ml',
  'today.hydration.add500': '+500 ml',
  'today.activity.title': 'Activity',
  'today.activity.steps': '{steps} steps',
  'today.activity.noSteps': 'No steps logged',
  'today.activity.exerciseCalories': '{calories} active kcal (deduplicated)',
  'today.activity.activityCount': '{count} activity(ies)',
  'today.activity.emptyState': 'No activity logged today.',
  'today.activity.logActivity': 'Log Activity',

  // Fasting & Streaks card (§12)
  'today.fasting.title': 'Active fast',
  'today.fasting.protocol': 'Protocol {protocol}',
  'today.fasting.protocol.16_8': '16:8',
  'today.fasting.protocol.18_6': '18:6',
  'today.fasting.protocol.14_10': '14:10',
  'today.fasting.protocol.20_4': '20:4',
  'today.fasting.protocol.CUSTOM': 'Custom',
  'today.fasting.elapsed': 'Elapsed: {duration}',
  'today.fasting.remaining': 'Remaining: {duration}',
  'today.fasting.percent': '{percent}%',
  'today.streaks.title': 'Streaks & Daily Check-in',
  'today.streaks.nutrition': 'Nutrition',
  'today.streaks.training': 'Training',
  'today.streaks.water': 'Water',
  'today.streaks.completion': 'Completed days',
  'today.streaks.days': '{count}d',
  'today.streaks.completeDayCta': 'Complete Day',
  'today.streaks.reopenDayCta': 'Reopen Day',
  'today.streaks.viewProgressCta': 'View Progress',

  // Contextual Quick Action Sheet (§9)
  'today.quickSheet.title': 'Quick Action',
  'today.quickSheet.subtitle': 'Choose what you want to log.',
  'today.quickSheet.close': 'Close',
  'today.quickAction.RESUME_WORKOUT.label': 'Resume workout',
  'today.quickAction.RESUME_WORKOUT.subtitle':
    'Continue "{title}" ({sets} set(s))',
  'today.quickAction.START_WORKOUT.label': 'Start workout',
  'today.quickAction.START_WORKOUT.subtitle': 'Begin a new workout or routine',
  'today.quickAction.LOG_FOOD.label': 'Log food',
  'today.quickAction.LOG_FOOD.subtitle':
    'Search or scan a food into your diary',
  'today.quickAction.QUICK_ADD.label': 'Quick add (macros)',
  'today.quickAction.QUICK_ADD.subtitle': 'Enter calories and macros directly',
  'today.quickAction.LOG_WATER.label': 'Log water',
  'today.quickAction.LOG_WATER.subtitle': 'Record hydration intake',
  'today.quickAction.LOG_WEIGHT.label': 'Log weight',
  'today.quickAction.LOG_WEIGHT.subtitle': 'Record body weight or measurement',
  'today.quickAction.LOG_ACTIVITY.label': 'Log activity',
  'today.quickAction.LOG_ACTIVITY.subtitle':
    'Cardio, walking, sports, or manual steps',
  'today.quickAction.COMPLETE_DAY.label': 'Complete day',
  'today.quickAction.COMPLETE_DAY.subtitle': 'Close out today’s nutrition log',
  'today.quickAction.REOPEN_DAY.label': 'Reopen day',
  'today.quickAction.REOPEN_DAY.subtitle':
    'Edit today’s completed daily check-in',
};

export function tToday(
  locale: 'fr' | 'en',
  key: TodayMessageKey,
  params?: Record<string, string | number>,
): string {
  const messages = locale === 'fr' ? todayFr : todayEn;
  if (
    key === 'today.training.activeProgress' &&
    typeof params?.exercises === 'number' &&
    typeof params.sets === 'number'
  ) {
    return formatMessage(messages, key, locale, {
      exercises: formatMessage(
        messages,
        'today.training.exerciseCount',
        locale,
        { count: params.exercises },
      ),
      sets: formatMessage(messages, 'today.training.setCount', locale, {
        count: params.sets,
      }),
    });
  }
  return formatMessage(messages, key, locale, params);
}
