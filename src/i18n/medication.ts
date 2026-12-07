import {
  MEDICAL_SAFETY_DISCLAIMER_EN,
  MEDICAL_SAFETY_DISCLAIMER_FR,
} from '../services/medicationTracking';

export const medicationFr = {
  // Medical safety disclaimer banner (§133, §136, §227)
  'medication.disclaimer.badge': 'Avis non médical',
  'medication.disclaimer.primary': MEDICAL_SAFETY_DISCLAIMER_FR,
  'medication.disclaimer.context.MEDICATION':
    'Journal personnel uniquement. L’application ne calcule aucune posologie et ne fournit aucun avis médical.',
  'medication.disclaimer.context.FASTING':
    'Outil de suivi personnel uniquement. Ne remplace pas l’avis d’un professionnel de santé.',
  'medication.disclaimer.context.ENERGY':
    'Estimations informatives uniquement. Consultez un professionnel de santé pour tout suivi médical.',
  'medication.disclaimer.context.GENERAL':
    'Outil de suivi personnel non médical.',

  // Header & strict privacy isolation (§136)
  'medication.title': 'Suivi facultatif de traitement',
  'medication.subtitle':
    'Journal privé et facultatif (GLP-1 ou autre) pour consigner vos prises selon les consignes de votre prescripteur.',
  'medication.privacyBadge': 'Privé',
  'medication.privacyNote':
    'Verrouillage privé actif : ces données restent strictement privées et exclues des flux sociaux et des exports par défaut.',

  // Opt-in activation (§133)
  'medication.optIn.title': 'Activation facultative',
  'medication.optIn.statusEnabled': 'Suivi activé',
  'medication.optIn.statusDisabled': 'Suivi désactivé par défaut',
  'medication.optIn.ackLabel':
    'Je comprends qu’il s’agit uniquement d’un journal de suivi personnel sans conseil médical ni recommandation de dose.',
  'medication.optIn.ackRequired':
    'Veuillez cocher la confirmation non médicale avant d’activer ce suivi.',
  'medication.optIn.enable': 'Activer le suivi facultatif',
  'medication.optIn.disable': 'Désactiver le suivi',
  'medication.optIn.disabledHint':
    'Ce module reste désactivé tant que vous ne l’activez pas explicitement.',

  // Neutral factual summary (§136)
  'medication.summary.title': 'Résumé factuel',
  'medication.summary.totalDoses': 'Prises enregistrées : {count}',
  'medication.summary.lastDate': 'Dernière prise : {date}',
  'medication.summary.noDate': 'Aucune prise enregistrée',

  // User-defined reminder schedule (§134)
  'medication.reminders.title': 'Rappels définis par vos soins',
  'medication.reminders.subtitle':
    'Choisissez librement vos jours et votre heure. Aucune fréquence n’est suggérée par l’application.',
  'medication.reminders.enableToggle': 'Configurer un rappel',
  'medication.reminders.disableToggle': 'Désactiver les rappels',
  'medication.reminders.labelInput': 'Libellé du rappel (facultatif)',
  'medication.reminders.labelPlaceholder': 'Ex. Suivi hebdomadaire',
  'medication.reminders.daysLabel': 'Jours choisis',
  'medication.reminders.timeLabel': 'Heure du rappel (HH:MM)',
  'medication.reminders.timePlaceholder': '08:00',
  'medication.reminders.save': 'Enregistrer le rappel',
  'medication.reminders.clear': 'Supprimer les rappels',
  'medication.reminders.invalidTime':
    'Saisissez une heure valide au format HH:MM (ex. 08:30).',
  'medication.reminders.selectDayRequired':
    'Sélectionnez au moins un jour pour programmer un rappel.',
  'medication.reminders.status.off': 'Rappels désactivés',
  'medication.reminders.status.ready': 'Rappels prêts (aucun horaire défini)',
  'medication.reminders.status.scheduled': 'Rappels programmés',
  'medication.reminders.status.denied':
    'Autorisation de notification refusée sur l’appareil',
  'medication.reminders.status.unavailable':
    'Notifications locales indisponibles dans cet environnement',
  'medication.reminders.status.error': 'Impossible de synchroniser les rappels',

  // Days of week
  'medication.day.MON': 'Lun',
  'medication.day.TUE': 'Mar',
  'medication.day.WED': 'Mer',
  'medication.day.THU': 'Jeu',
  'medication.day.FRI': 'Ven',
  'medication.day.SAT': 'Sam',
  'medication.day.SUN': 'Dim',

  // Dose log form (§133)
  'medication.dose.formTitle': 'Enregistrer une prise',
  'medication.dose.nameLabel': 'Nom du traitement',
  'medication.dose.namePlaceholder': 'Ex. Traitement prescrit',
  'medication.dose.categoryLabel': 'Catégorie',
  'medication.dose.category.GLP1': 'GLP-1',
  'medication.dose.category.OTHER_OPTIONAL': 'Autre (facultatif)',
  'medication.dose.valueLabel': 'Dose',
  'medication.dose.valuePlaceholder': 'Ex. 0.5',
  'medication.dose.unitLabel': 'Unité',
  'medication.dose.dateLabel': 'Date (AAAA-MM-JJ)',
  'medication.dose.timeLabel': 'Heure (HH:MM)',
  'medication.dose.siteLabel': 'Zone / site (facultatif)',
  'medication.dose.sitePlaceholder': 'Ex. Abdomen gauche',
  'medication.dose.noteLabel': 'Note personnelle (facultatif)',
  'medication.dose.notePlaceholder': 'Observation personnelle…',
  'medication.dose.submit': 'Enregistrer la prise',
  'medication.dose.saving': 'Enregistrement…',
  'medication.dose.invalidName': 'Saisissez un nom de traitement.',
  'medication.dose.invalidValue': 'Saisissez une dose numérique positive.',
  'medication.dose.invalidDate': 'Format de date invalide (AAAA-MM-JJ).',
  'medication.dose.invalidTime': 'Format d’heure invalide (HH:MM).',
  'medication.dose.error': 'Impossible d’enregistrer cette prise.',

  // Dose history
  'medication.history.title': 'Historique des prises',
  'medication.history.empty': 'Aucune prise enregistrée pour le moment.',
  'medication.delete.request': 'Supprimer',
  'medication.delete.confirmPrompt':
    'Confirmer la suppression de cette entrée ?',
  'medication.delete.confirm': 'Confirmer',
  'medication.delete.cancel': 'Annuler',

  // Side-effect tracking (§135)
  'medication.sideEffects.title': 'Journal des effets ressentis',
  'medication.sideEffects.subtitle':
    'Consignez vos observations personnelles de manière factuelle et privée.',
  'medication.sideEffects.disabledNotice':
    'Activez d’abord le suivi facultatif de traitement pour enregistrer des effets ressentis.',
  'medication.sideEffects.symptomLabel': 'Symptôme observé',
  'medication.sideEffects.symptom.NAUSEA': 'Nausée',
  'medication.sideEffects.symptom.FATIGUE': 'Fatigue',
  'medication.sideEffects.symptom.HEADACHE': 'Maux de tête',
  'medication.sideEffects.symptom.APPETITE_CHANGE': 'Changement d’appétit',
  'medication.sideEffects.symptom.GI_DISCOMFORT': 'Inconfort digestif',
  'medication.sideEffects.symptom.DIZZINESS': 'Vertiges',
  'medication.sideEffects.symptom.OTHER': 'Autre',
  'medication.sideEffects.customSymptomLabel': 'Précision (facultatif)',
  'medication.sideEffects.customSymptomPlaceholder':
    'Décrivez brièvement le symptôme',
  'medication.sideEffects.severityLabel': 'Intensité ressentie (1 à 5)',
  'medication.sideEffects.severityValue': 'Intensité {level}/5',
  'medication.sideEffects.dateLabel': 'Date (AAAA-MM-JJ)',
  'medication.sideEffects.timeLabel': 'Heure (HH:MM)',
  'medication.sideEffects.noteLabel': 'Note personnelle (facultatif)',
  'medication.sideEffects.notePlaceholder': 'Contexte, moment de la journée…',
  'medication.sideEffects.submit': 'Enregistrer l’effet ressenti',
  'medication.sideEffects.saving': 'Enregistrement…',
  'medication.sideEffects.invalidDate': 'Format de date invalide (AAAA-MM-JJ).',
  'medication.sideEffects.invalidTime': 'Format d’heure invalide (HH:MM).',
  'medication.sideEffects.error': 'Impossible d’enregistrer cette entrée.',
  'medication.sideEffects.historyTitle': 'Historique des effets ressentis',
  'medication.sideEffects.empty': 'Aucun effet enregistré pour le moment.',
} as const;

export type MedicationMessageKey = keyof typeof medicationFr;

export const medicationEn: Record<MedicationMessageKey, string> = {
  // Medical safety disclaimer banner (§133, §136, §227)
  'medication.disclaimer.badge': 'Non-medical notice',
  'medication.disclaimer.primary': MEDICAL_SAFETY_DISCLAIMER_EN,
  'medication.disclaimer.context.MEDICATION':
    'Personal log only. This app never recommends dosages, schedules, or medical decisions.',
  'medication.disclaimer.context.FASTING':
    'Personal tracking tool only. Does not replace guidance from a qualified healthcare professional.',
  'medication.disclaimer.context.ENERGY':
    'Informational estimates only. Consult a healthcare professional for medical guidance.',
  'medication.disclaimer.context.GENERAL':
    'Non-medical personal tracking tool.',

  // Header & strict privacy isolation (§136)
  'medication.title': 'Optional Medication Tracking',
  'medication.subtitle':
    'Private, opt-in log (GLP-1 or other) to record entries according to your prescriber’s instructions.',
  'medication.privacyBadge': 'Private',
  'medication.privacyNote':
    'Privacy lock active: these entries stay strictly private and excluded from social feeds and default exports.',

  // Opt-in activation (§133)
  'medication.optIn.title': 'Opt-in activation',
  'medication.optIn.statusEnabled': 'Tracking enabled',
  'medication.optIn.statusDisabled': 'Disabled by default',
  'medication.optIn.ackLabel':
    'I understand this is a personal tracking log only and provides no medical advice or dosing recommendations.',
  'medication.optIn.ackRequired':
    'Please check the non-medical acknowledgment before enabling tracking.',
  'medication.optIn.enable': 'Enable optional tracking',
  'medication.optIn.disable': 'Disable tracking',
  'medication.optIn.disabledHint':
    'This feature remains disabled unless you explicitly opt in.',

  // Neutral factual summary (§136)
  'medication.summary.title': 'Factual summary',
  'medication.summary.totalDoses': 'Logged doses: {count}',
  'medication.summary.lastDate': 'Last logged date: {date}',
  'medication.summary.noDate': 'No doses logged yet',

  // User-defined reminder schedule (§134)
  'medication.reminders.title': 'User-defined reminders',
  'medication.reminders.subtitle':
    'Choose your own days and time. This app never suggests dosing intervals or schedules.',
  'medication.reminders.enableToggle': 'Configure reminder',
  'medication.reminders.disableToggle': 'Turn off reminders',
  'medication.reminders.labelInput': 'Reminder label (optional)',
  'medication.reminders.labelPlaceholder': 'e.g. Weekly check-in',
  'medication.reminders.daysLabel': 'Selected days',
  'medication.reminders.timeLabel': 'Reminder time (HH:MM)',
  'medication.reminders.timePlaceholder': '08:00',
  'medication.reminders.save': 'Save reminder schedule',
  'medication.reminders.clear': 'Clear reminders',
  'medication.reminders.invalidTime':
    'Enter a valid time in HH:MM format (e.g. 08:30).',
  'medication.reminders.selectDayRequired':
    'Select at least one day to schedule a reminder.',
  'medication.reminders.status.off': 'Reminders off',
  'medication.reminders.status.ready': 'Reminders ready (no schedule set)',
  'medication.reminders.status.scheduled': 'Reminders scheduled',
  'medication.reminders.status.denied':
    'Notification permission denied on device',
  'medication.reminders.status.unavailable':
    'Local notifications unavailable in this environment',
  'medication.reminders.status.error': 'Unable to sync reminders',

  // Days of week
  'medication.day.MON': 'Mon',
  'medication.day.TUE': 'Tue',
  'medication.day.WED': 'Wed',
  'medication.day.THU': 'Thu',
  'medication.day.FRI': 'Fri',
  'medication.day.SAT': 'Sat',
  'medication.day.SUN': 'Sun',

  // Dose log form (§133)
  'medication.dose.formTitle': 'Log a dose',
  'medication.dose.nameLabel': 'Medication name',
  'medication.dose.namePlaceholder': 'e.g. Prescribed entry',
  'medication.dose.categoryLabel': 'Category',
  'medication.dose.category.GLP1': 'GLP-1',
  'medication.dose.category.OTHER_OPTIONAL': 'Other (optional)',
  'medication.dose.valueLabel': 'Dose',
  'medication.dose.valuePlaceholder': 'e.g. 0.5',
  'medication.dose.unitLabel': 'Unit',
  'medication.dose.dateLabel': 'Date (YYYY-MM-DD)',
  'medication.dose.timeLabel': 'Time (HH:MM)',
  'medication.dose.siteLabel': 'Site / location (optional)',
  'medication.dose.sitePlaceholder': 'e.g. Left abdomen',
  'medication.dose.noteLabel': 'Personal note (optional)',
  'medication.dose.notePlaceholder': 'Personal observation…',
  'medication.dose.submit': 'Save dose log',
  'medication.dose.saving': 'Saving…',
  'medication.dose.invalidName': 'Enter a medication name.',
  'medication.dose.invalidValue': 'Enter a positive numeric dose.',
  'medication.dose.invalidDate': 'Invalid date format (YYYY-MM-DD).',
  'medication.dose.invalidTime': 'Invalid time format (HH:MM).',
  'medication.dose.error': 'Unable to save this dose log.',

  // Dose history
  'medication.history.title': 'Dose history',
  'medication.history.empty': 'No doses logged yet.',
  'medication.delete.request': 'Delete',
  'medication.delete.confirmPrompt': 'Confirm deletion of this entry?',
  'medication.delete.confirm': 'Confirm',
  'medication.delete.cancel': 'Cancel',

  // Side-effect tracking (§135)
  'medication.sideEffects.title': 'Side-Effect Log',
  'medication.sideEffects.subtitle':
    'Record personal observations factually and privately.',
  'medication.sideEffects.disabledNotice':
    'Enable optional medication tracking first to log side effects.',
  'medication.sideEffects.symptomLabel': 'Observed symptom',
  'medication.sideEffects.symptom.NAUSEA': 'Nausea',
  'medication.sideEffects.symptom.FATIGUE': 'Fatigue',
  'medication.sideEffects.symptom.HEADACHE': 'Headache',
  'medication.sideEffects.symptom.APPETITE_CHANGE': 'Appetite change',
  'medication.sideEffects.symptom.GI_DISCOMFORT': 'GI discomfort',
  'medication.sideEffects.symptom.DIZZINESS': 'Dizziness',
  'medication.sideEffects.symptom.OTHER': 'Other',
  'medication.sideEffects.customSymptomLabel': 'Custom symptom (optional)',
  'medication.sideEffects.customSymptomPlaceholder':
    'Briefly describe the symptom',
  'medication.sideEffects.severityLabel': 'Severity (1 to 5)',
  'medication.sideEffects.severityValue': 'Severity {level}/5',
  'medication.sideEffects.dateLabel': 'Date (YYYY-MM-DD)',
  'medication.sideEffects.timeLabel': 'Time (HH:MM)',
  'medication.sideEffects.noteLabel': 'Personal note (optional)',
  'medication.sideEffects.notePlaceholder': 'Context, time of day…',
  'medication.sideEffects.submit': 'Save side-effect log',
  'medication.sideEffects.saving': 'Saving…',
  'medication.sideEffects.invalidDate': 'Invalid date format (YYYY-MM-DD).',
  'medication.sideEffects.invalidTime': 'Invalid time format (HH:MM).',
  'medication.sideEffects.error': 'Unable to save this entry.',
  'medication.sideEffects.historyTitle': 'Side-effect history',
  'medication.sideEffects.empty': 'No side effects logged yet.',
};

export function tMedication(
  locale: 'fr' | 'en',
  key: MedicationMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? medicationFr[key] : medicationEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
