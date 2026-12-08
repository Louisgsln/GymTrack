export const onboardingFr = {
  // Header & navigation (§11)
  'onboarding.title': 'Configuration du profil',
  'onboarding.subtitle':
    'Personnalisez votre expérience. Chaque étape facultative peut être ignorée.',
  'onboarding.stepProgress': 'Étape {current} sur {total}',
  'onboarding.stepBadge': '{current}/{total}',
  'onboarding.back': 'Retour',
  'onboarding.next': 'Suivant',
  'onboarding.skipStep': 'Passer cette étape',
  'onboarding.skipAll': 'Tout ignorer',
  'onboarding.finish': 'Terminer',
  'onboarding.saving': 'Enregistrement…',
  'onboarding.optionalHint': 'Tous les champs de cette étape sont facultatifs.',

  // Step titles & subtitles (0..5)
  'onboarding.step.IDENTITY.title': 'Identité et unités',
  'onboarding.step.IDENTITY.subtitle':
    'Choisissez votre nom affiché, votre langue et vos unités préférées.',
  'onboarding.step.BODY_METRICS.title': 'Mesures corporelles',
  'onboarding.step.BODY_METRICS.subtitle':
    'Facultatif : sert uniquement à estimer vos besoins énergétiques indicatifs.',
  'onboarding.step.GOALS_ACTIVITY.title': 'Objectif et activité',
  'onboarding.step.GOALS_ACTIVITY.subtitle':
    'Indiquez votre priorité actuelle et votre niveau d’activité quotidien.',
  'onboarding.step.TRAINING_PROFILE.title': 'Profil d’entraînement',
  'onboarding.step.TRAINING_PROFILE.subtitle':
    'Précisez votre expérience, votre fréquence et le matériel disponible.',
  'onboarding.step.DIETARY_ALLERGENS.title': 'Préférences alimentaires',
  'onboarding.step.DIETARY_ALLERGENS.subtitle':
    'Sélectionnez vos préférences alimentaires et allergènes éventuels.',
  'onboarding.step.REVIEW.title': 'Récapitulatif',
  'onboarding.step.REVIEW.subtitle':
    'Vérifiez votre profil avant de démarrer. Vous pourrez tout modifier plus tard.',

  // Step 0 — Identity & Units
  'onboarding.field.displayName': 'Nom affiché',
  'onboarding.field.displayNamePlaceholder': 'Ex. Alex Martin',
  'onboarding.field.username': 'Nom d’utilisateur',
  'onboarding.field.usernamePlaceholder': 'ex. alex_martin',
  'onboarding.field.usernameHelp':
    '3 à 32 caractères : minuscules, chiffres, tiret (-) ou underscore (_).',
  'onboarding.field.locale': 'Langue',
  'onboarding.locale.fr': 'Français',
  'onboarding.locale.en': 'English',
  'onboarding.field.weightUnit': 'Unité de poids',
  'onboarding.field.distanceUnit': 'Unité de distance',
  'onboarding.field.measurementUnit': 'Unité de mensurations',

  // Step 1 — Body Metrics
  'onboarding.field.birthDate': 'Date de naissance (AAAA-MM-JJ)',
  'onboarding.field.birthDatePlaceholder': '1995-05-15',
  'onboarding.field.biologicalSex': 'Sexe biologique (facultatif)',
  'onboarding.field.biologicalSexHelp':
    'Uniquement utilisé dans la formule Mifflin-St Jeor si vous souhaitez l’indiquer.',
  'onboarding.sex.MALE': 'Homme',
  'onboarding.sex.FEMALE': 'Femme',
  'onboarding.sex.UNSPECIFIED': 'Non précisé',
  'onboarding.field.heightCm': 'Taille (cm)',
  'onboarding.field.heightIn': 'Taille (in)',
  'onboarding.field.weightKg': 'Poids actuel (kg)',
  'onboarding.field.weightLb': 'Poids actuel (lb)',
  'onboarding.field.targetWeightKg': 'Poids cible (kg)',
  'onboarding.field.targetWeightLb': 'Poids cible (lb)',

  // Step 2 — Goals & Activity
  'onboarding.field.fitnessGoal': 'Objectif principal',
  'onboarding.goal.FAT_LOSS': 'Perte de masse grasse',
  'onboarding.goal.MUSCLE_GAIN': 'Prise de masse musculaire',
  'onboarding.goal.STRENGTH': 'Force',
  'onboarding.goal.RECOMPOSITION': 'Recomposition corporelle',
  'onboarding.goal.MAINTENANCE': 'Maintien',
  'onboarding.goal.ENDURANCE': 'Endurance',
  'onboarding.field.activityLevel': 'Niveau d’activité',
  'onboarding.activity.SEDENTARY': 'Sédentaire',
  'onboarding.activity.LIGHT': 'Légèrement actif',
  'onboarding.activity.MODERATE': 'Modérément actif',
  'onboarding.activity.ACTIVE': 'Actif',
  'onboarding.activity.VERY_ACTIVE': 'Très actif',

  // Step 3 — Training Profile
  'onboarding.field.liftingExperience': 'Expérience en musculation',
  'onboarding.experience.BEGINNER': 'Débutant',
  'onboarding.experience.INTERMEDIATE': 'Intermédiaire',
  'onboarding.experience.ADVANCED': 'Avancé',
  'onboarding.field.weeklySessions': 'Séances par semaine (0–14)',
  'onboarding.field.availableEquipment': 'Matériel disponible',

  // Step 4 — Dietary & Allergens
  'onboarding.field.dietaryPreferences': 'Préférences alimentaires',
  'onboarding.diet.vegetarian': 'Végétarien',
  'onboarding.diet.vegan': 'Végan',
  'onboarding.diet.pescatarian': 'Pescétarien',
  'onboarding.diet.halal': 'Halal',
  'onboarding.diet.kosher': 'Casher',
  'onboarding.diet.high_protein': 'Riche en protéines',
  'onboarding.diet.gluten_free': 'Sans gluten',
  'onboarding.diet.dairy_free': 'Sans produits laitiers',
  'onboarding.field.allergens': 'Allergènes',
  'onboarding.allergen.peanuts': 'Arachides',
  'onboarding.allergen.tree_nuts': 'Fruits à coque',
  'onboarding.allergen.milk': 'Lait',
  'onboarding.allergen.eggs': 'Œufs',
  'onboarding.allergen.soy': 'Soja',
  'onboarding.allergen.wheat': 'Blé',
  'onboarding.allergen.fish': 'Poisson',
  'onboarding.allergen.shellfish': 'Crustacés',
  'onboarding.allergen.sesame': 'Sésame',

  // Step 5 — Review & Energy Preview
  'onboarding.review.summaryTitle': 'Votre profil',
  'onboarding.review.notProvided': 'Non renseigné',
  'onboarding.review.sessionsPerWeek': '{count} séance(s) / semaine',
  'onboarding.review.energyTitle': 'Estimation énergétique indicative',
  'onboarding.review.energyFormula': 'Formule : Mifflin-St Jeor',
  'onboarding.review.bmr': 'Métabolisme de base (BMR) : {value} kcal/j',
  'onboarding.review.tdee': 'Dépense journalière (TDEE) : {value} kcal/j',
  'onboarding.review.recommendedCalories':
    'Repère calorique estimé : {value} kcal/j',
  'onboarding.review.dailyAdjustment': 'Ajustement quotidien : {value} kcal',
  'onboarding.review.floorNotice':
    'Plancher de prudence appliqué (1 200 kcal/j minimum).',
  'onboarding.review.nonMedicalDisclaimer':
    'Estimation mathématique indicative (Mifflin-St Jeor), sans valeur médicale ni diététique. Consultez un professionnel de santé pour un suivi personnalisé.',
  'onboarding.review.energySkipped':
    'Mesures corporelles non renseignées : aucune estimation calorique calculée. Vous pourrez la configurer plus tard.',

  // Validation & error messages
  'onboarding.error.INVALID_DISPLAY_NAME':
    'Le nom affiché doit contenir entre 1 et 80 caractères.',
  'onboarding.error.INVALID_USERNAME':
    'Le nom d’utilisateur doit contenir 3 à 32 caractères (a-z, 0-9, _ ou -).',
  'onboarding.error.INVALID_AVATAR_URL':
    'L’adresse d’avatar renseignée est invalide.',
  'onboarding.error.INVALID_LOCALE': 'Langue non prise en charge.',
  'onboarding.error.INVALID_WEIGHT_UNIT': 'Unité de poids invalide.',
  'onboarding.error.INVALID_DISTANCE_UNIT': 'Unité de distance invalide.',
  'onboarding.error.INVALID_MEASUREMENT_UNIT': 'Unité de mesure invalide.',
  'onboarding.error.INVALID_BIRTH_DATE':
    'Saisissez une date valide au format AAAA-MM-JJ (âge entre 10 et 120 ans).',
  'onboarding.error.INVALID_BIOLOGICAL_SEX': 'Valeur de sexe invalide.',
  'onboarding.error.INVALID_HEIGHT':
    'La taille doit être comprise entre 50 et 280 cm.',
  'onboarding.error.INVALID_HEIGHT_IN':
    'La taille doit être comprise entre 20 et 110 in.',
  'onboarding.error.INVALID_WEIGHT':
    'Le poids doit être compris entre 10 et 500 kg.',
  'onboarding.error.INVALID_WEIGHT_LB':
    'Le poids doit être compris entre 22 et 1 102 lb.',
  'onboarding.error.INVALID_TARGET_WEIGHT':
    'Le poids cible doit être compris entre 10 et 500 kg.',
  'onboarding.error.INVALID_TARGET_WEIGHT_LB':
    'Le poids cible doit être compris entre 22 et 1 102 lb.',
  'onboarding.error.INVALID_FITNESS_GOAL': 'Objectif principal invalide.',
  'onboarding.error.INVALID_ACTIVITY_LEVEL': 'Niveau d’activité invalide.',
  'onboarding.error.INVALID_LIFTING_EXPERIENCE':
    'Niveau d’expérience invalide.',
  'onboarding.error.INVALID_WEEKLY_SESSIONS':
    'Le nombre de séances doit être un entier entre 0 et 14.',
  'onboarding.error.INVALID_EQUIPMENT':
    'Un ou plusieurs équipements sélectionnés ne sont pas reconnus.',
  'onboarding.error.INVALID_DIETARY_PREFERENCES':
    'Les préférences alimentaires renseignées sont invalides.',
  'onboarding.error.INVALID_ALLERGENS':
    'Les allergènes renseignés sont invalides.',
  'onboarding.error.saveFailed':
    'Impossible d’enregistrer cette étape. Veuillez réessayer.',
} as const;

export type OnboardingMessageKey = keyof typeof onboardingFr;

export const onboardingEn: Record<OnboardingMessageKey, string> = {
  // Header & navigation (§11)
  'onboarding.title': 'Profile Setup',
  'onboarding.subtitle':
    'Personalize your experience. Every optional step can be skipped.',
  'onboarding.stepProgress': 'Step {current} of {total}',
  'onboarding.stepBadge': '{current}/{total}',
  'onboarding.back': 'Back',
  'onboarding.next': 'Next',
  'onboarding.skipStep': 'Skip Step',
  'onboarding.skipAll': 'Skip All',
  'onboarding.finish': 'Finish',
  'onboarding.saving': 'Saving…',
  'onboarding.optionalHint': 'All fields on this step are optional.',

  // Step titles & subtitles (0..5)
  'onboarding.step.IDENTITY.title': 'Identity & Units',
  'onboarding.step.IDENTITY.subtitle':
    'Choose your display name, language, and preferred measurement units.',
  'onboarding.step.BODY_METRICS.title': 'Body Metrics',
  'onboarding.step.BODY_METRICS.subtitle':
    'Optional: used only to compute an informational energy preview.',
  'onboarding.step.GOALS_ACTIVITY.title': 'Goals & Activity',
  'onboarding.step.GOALS_ACTIVITY.subtitle':
    'Select your main fitness goal and everyday activity level.',
  'onboarding.step.TRAINING_PROFILE.title': 'Training Profile',
  'onboarding.step.TRAINING_PROFILE.subtitle':
    'Share your lifting experience, weekly frequency, and available equipment.',
  'onboarding.step.DIETARY_ALLERGENS.title': 'Dietary & Allergens',
  'onboarding.step.DIETARY_ALLERGENS.subtitle':
    'Pick any dietary preferences or food allergens you want tracked.',
  'onboarding.step.REVIEW.title': 'Review',
  'onboarding.step.REVIEW.subtitle':
    'Check your profile summary before getting started. Everything can be edited later.',

  // Step 0 — Identity & Units
  'onboarding.field.displayName': 'Display name',
  'onboarding.field.displayNamePlaceholder': 'e.g. Alex Runner',
  'onboarding.field.username': 'Username',
  'onboarding.field.usernamePlaceholder': 'e.g. alex_runner',
  'onboarding.field.usernameHelp':
    '3–32 characters: lowercase letters, digits, hyphen (-), or underscore (_).',
  'onboarding.field.locale': 'Language',
  'onboarding.locale.fr': 'Français',
  'onboarding.locale.en': 'English',
  'onboarding.field.weightUnit': 'Weight unit',
  'onboarding.field.distanceUnit': 'Distance unit',
  'onboarding.field.measurementUnit': 'Body measurement unit',

  // Step 1 — Body Metrics
  'onboarding.field.birthDate': 'Birth date (YYYY-MM-DD)',
  'onboarding.field.birthDatePlaceholder': '1995-05-15',
  'onboarding.field.biologicalSex': 'Biological sex (optional)',
  'onboarding.field.biologicalSexHelp':
    'Used only in the Mifflin-St Jeor equation if you choose to provide it.',
  'onboarding.sex.MALE': 'Male',
  'onboarding.sex.FEMALE': 'Female',
  'onboarding.sex.UNSPECIFIED': 'Unspecified',
  'onboarding.field.heightCm': 'Height (cm)',
  'onboarding.field.heightIn': 'Height (in)',
  'onboarding.field.weightKg': 'Current weight (kg)',
  'onboarding.field.weightLb': 'Current weight (lb)',
  'onboarding.field.targetWeightKg': 'Target weight (kg)',
  'onboarding.field.targetWeightLb': 'Target weight (lb)',

  // Step 2 — Goals & Activity
  'onboarding.field.fitnessGoal': 'Primary goal',
  'onboarding.goal.FAT_LOSS': 'Fat loss',
  'onboarding.goal.MUSCLE_GAIN': 'Muscle gain',
  'onboarding.goal.STRENGTH': 'Strength',
  'onboarding.goal.RECOMPOSITION': 'Body recomposition',
  'onboarding.goal.MAINTENANCE': 'Maintenance',
  'onboarding.goal.ENDURANCE': 'Endurance',
  'onboarding.field.activityLevel': 'Activity level',
  'onboarding.activity.SEDENTARY': 'Sedentary',
  'onboarding.activity.LIGHT': 'Lightly active',
  'onboarding.activity.MODERATE': 'Moderately active',
  'onboarding.activity.ACTIVE': 'Active',
  'onboarding.activity.VERY_ACTIVE': 'Very active',

  // Step 3 — Training Profile
  'onboarding.field.liftingExperience': 'Lifting experience',
  'onboarding.experience.BEGINNER': 'Beginner',
  'onboarding.experience.INTERMEDIATE': 'Intermediate',
  'onboarding.experience.ADVANCED': 'Advanced',
  'onboarding.field.weeklySessions': 'Weekly sessions (0–14)',
  'onboarding.field.availableEquipment': 'Available equipment',

  // Step 4 — Dietary & Allergens
  'onboarding.field.dietaryPreferences': 'Dietary preferences',
  'onboarding.diet.vegetarian': 'Vegetarian',
  'onboarding.diet.vegan': 'Vegan',
  'onboarding.diet.pescatarian': 'Pescatarian',
  'onboarding.diet.halal': 'Halal',
  'onboarding.diet.kosher': 'Kosher',
  'onboarding.diet.high_protein': 'High protein',
  'onboarding.diet.gluten_free': 'Gluten-free',
  'onboarding.diet.dairy_free': 'Dairy-free',
  'onboarding.field.allergens': 'Allergens',
  'onboarding.allergen.peanuts': 'Peanuts',
  'onboarding.allergen.tree_nuts': 'Tree nuts',
  'onboarding.allergen.milk': 'Milk',
  'onboarding.allergen.eggs': 'Eggs',
  'onboarding.allergen.soy': 'Soy',
  'onboarding.allergen.wheat': 'Wheat',
  'onboarding.allergen.fish': 'Fish',
  'onboarding.allergen.shellfish': 'Shellfish',
  'onboarding.allergen.sesame': 'Sesame',

  // Step 5 — Review & Energy Preview
  'onboarding.review.summaryTitle': 'Your Profile',
  'onboarding.review.notProvided': 'Not provided',
  'onboarding.review.sessionsPerWeek': '{count} session(s) / week',
  'onboarding.review.energyTitle': 'Informational Energy Preview',
  'onboarding.review.energyFormula': 'Formula: Mifflin-St Jeor',
  'onboarding.review.bmr': 'Basal Metabolic Rate (BMR): {value} kcal/day',
  'onboarding.review.tdee': 'Daily Expenditure (TDEE): {value} kcal/day',
  'onboarding.review.recommendedCalories':
    'Estimated calorie target: {value} kcal/day',
  'onboarding.review.dailyAdjustment': 'Daily adjustment: {value} kcal',
  'onboarding.review.floorNotice':
    'Safety floor applied (1,200 kcal/day minimum).',
  'onboarding.review.nonMedicalDisclaimer':
    'Informational mathematical estimate (Mifflin-St Jeor), not medical or dietary advice. Consult a qualified professional for personalized guidance.',
  'onboarding.review.energySkipped':
    'Body metrics were skipped: no calorie estimate computed. You can configure this anytime later.',

  // Validation & error messages
  'onboarding.error.INVALID_DISPLAY_NAME':
    'Display name must be between 1 and 80 characters.',
  'onboarding.error.INVALID_USERNAME':
    'Username must be 3–32 characters (a-z, 0-9, _ or -).',
  'onboarding.error.INVALID_AVATAR_URL': 'Avatar URL is invalid.',
  'onboarding.error.INVALID_LOCALE': 'Unsupported language.',
  'onboarding.error.INVALID_WEIGHT_UNIT': 'Invalid weight unit.',
  'onboarding.error.INVALID_DISTANCE_UNIT': 'Invalid distance unit.',
  'onboarding.error.INVALID_MEASUREMENT_UNIT': 'Invalid measurement unit.',
  'onboarding.error.INVALID_BIRTH_DATE':
    'Enter a valid date in YYYY-MM-DD format (age 10–120).',
  'onboarding.error.INVALID_BIOLOGICAL_SEX': 'Invalid biological sex value.',
  'onboarding.error.INVALID_HEIGHT': 'Height must be between 50 and 280 cm.',
  'onboarding.error.INVALID_HEIGHT_IN': 'Height must be between 20 and 110 in.',
  'onboarding.error.INVALID_WEIGHT': 'Weight must be between 10 and 500 kg.',
  'onboarding.error.INVALID_WEIGHT_LB':
    'Weight must be between 22 and 1,102 lb.',
  'onboarding.error.INVALID_TARGET_WEIGHT':
    'Target weight must be between 10 and 500 kg.',
  'onboarding.error.INVALID_TARGET_WEIGHT_LB':
    'Target weight must be between 22 and 1,102 lb.',
  'onboarding.error.INVALID_FITNESS_GOAL': 'Invalid primary goal.',
  'onboarding.error.INVALID_ACTIVITY_LEVEL': 'Invalid activity level.',
  'onboarding.error.INVALID_LIFTING_EXPERIENCE': 'Invalid lifting experience.',
  'onboarding.error.INVALID_WEEKLY_SESSIONS':
    'Weekly sessions must be an integer between 0 and 14.',
  'onboarding.error.INVALID_EQUIPMENT':
    'One or more selected equipment items are not recognized.',
  'onboarding.error.INVALID_DIETARY_PREFERENCES':
    'Provided dietary preferences are invalid.',
  'onboarding.error.INVALID_ALLERGENS': 'Provided allergens are invalid.',
  'onboarding.error.saveFailed': 'Unable to save this step. Please try again.',
};

export function tOnboarding(
  locale: 'fr' | 'en',
  key: OnboardingMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? onboardingFr[key] : onboardingEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
