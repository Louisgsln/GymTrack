import { APP_NAME } from '../constants/brand';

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
  'onboarding.start': `Accéder à ${APP_NAME}`,
  'onboarding.edit': 'Modifier',
  'onboarding.applyChanges': 'Enregistrer',
  'onboarding.addSession': 'Ajouter une séance par semaine',
  'onboarding.removeSession': 'Retirer une séance par semaine',
  'onboarding.cloudProfile':
    'Votre profil sera sauvegardé dans votre compte dès la fin du questionnaire.',
  'onboarding.optional': 'Facultatif',
  'onboarding.saving': 'Enregistrement…',
  'onboarding.optionalHint': 'Tous les champs de cette étape sont facultatifs.',

  // Step titles & subtitles (0..5)
  'onboarding.step.IDENTITY.setup': 'Votre profil',
  'onboarding.step.IDENTITY.title': 'Identité et unités',
  'onboarding.step.IDENTITY.subtitle':
    'Vous pourrez changer de sport à tout moment dans votre profil.',
  'onboarding.step.BODY_METRICS.title': 'Vos mesures',
  'onboarding.step.BODY_METRICS.subtitle':
    'Ces informations permettent d’estimer vos besoins énergétiques à partir de 18 ans.',
  'onboarding.step.GOALS_ACTIVITY.title': 'Objectif et activité',
  'onboarding.step.GOALS_ACTIVITY.subtitle':
    'Quel est votre objectif en ce moment ?',
  'onboarding.step.TRAINING_PROFILE.title': 'Votre rythme',
  'onboarding.step.TRAINING_PROFILE.subtitle':
    'Combien de séances prévoyez-vous par semaine ?',
  'onboarding.step.DIETARY_ALLERGENS.title': 'Alimentation',
  'onboarding.step.DIETARY_ALLERGENS.subtitle':
    'Plusieurs choix sont possibles.',
  'onboarding.step.REVIEW.title': 'Récapitulatif',
  'onboarding.step.REVIEW.subtitle': 'Vérifiez vos réponses avant de terminer.',

  // Step 0 — Identity & Units
  'onboarding.field.trainingInterest': 'Votre pratique',
  'onboarding.interest.strength': 'Musculation',
  'onboarding.interest.running': 'Course à pied',
  'onboarding.interest.both': 'Les deux',
  'onboarding.field.displayName': 'Nom affiché',
  'onboarding.field.displayNamePlaceholder': 'Ex. Alex Martin',
  'onboarding.field.username': 'Nom d’utilisateur',
  'onboarding.field.optionalUsername': 'Nom d’utilisateur (facultatif)',
  'onboarding.field.usernamePlaceholder': 'ex. alex_martin',
  'onboarding.field.usernameHelp':
    '3 à 32 caractères (a-z, 0-9, _ ou -). Le pseudo sera définitif à la fin de l’inscription.',
  'onboarding.field.locale': 'Langue',
  'onboarding.locale.fr': 'Français',
  'onboarding.locale.en': 'English',
  'onboarding.field.weightUnit': 'Poids',
  'onboarding.field.distanceUnit': 'Distance',
  'onboarding.field.measurementUnit': 'Mensurations',

  // Step 1 — Body Metrics
  'onboarding.field.birthDate': 'Date de naissance (AAAA-MM-JJ)',
  'onboarding.field.birthDatePlaceholder': '1995-05-15',
  'onboarding.field.birthDateLocal': 'Date de naissance (JJ/MM/AAAA)',
  'onboarding.field.birthDateLocalPlaceholder': '15/05/1995',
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
  'onboarding.sport.goalShort.FAT_LOSS': 'Perte de gras',
  'onboarding.sport.goalShort.MUSCLE_GAIN': 'Prise de muscle',
  'onboarding.sport.goalShort.RECOMPOSITION': 'Recomposition',
  'onboarding.field.activityLevel': 'Niveau d’activité',
  'onboarding.activity.SEDENTARY': 'Sédentaire',
  'onboarding.activity.LIGHT': 'Légèrement actif',
  'onboarding.activity.MODERATE': 'Modérément actif',
  'onboarding.activity.ACTIVE': 'Actif',
  'onboarding.activity.VERY_ACTIVE': 'Très actif',
  'onboarding.sport.activityHint.pick':
    'Choisissez le niveau qui décrit le mieux vos journées.',
  'onboarding.sport.activityHint.SEDENTARY':
    'Vous passez la plupart de la journée en position assise.',
  'onboarding.sport.activityHint.LIGHT':
    'Vous marchez un peu pour vos trajets ou vos courses.',
  'onboarding.sport.activityHint.MODERATE':
    'Vous marchez régulièrement ou faites du sport plusieurs fois par semaine.',
  'onboarding.sport.activityHint.ACTIVE':
    'Vous marchez beaucoup ou faites du sport presque tous les jours.',
  'onboarding.sport.activityHint.VERY_ACTIVE':
    'Votre travail est physique ou vos entraînements sont longs et intenses.',

  // Step 3 — Training Profile
  'onboarding.field.liftingExperience': 'Expérience en musculation',
  'onboarding.experience.BEGINNER': 'Débutant',
  'onboarding.experience.INTERMEDIATE': 'Intermédiaire',
  'onboarding.experience.ADVANCED': 'Avancé',
  'onboarding.field.weeklySessions': 'Séances par semaine (0–14)',
  'onboarding.field.availableEquipment': 'Matériel disponible',
  'onboarding.field.optionalEquipment': 'Matériel disponible (facultatif)',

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
  'onboarding.sport.measures': 'Mes mesures',
  'onboarding.sport.usernameLocked': 'Non modifiable',
  'onboarding.sport.usernameHint':
    'Le pseudo est facultatif. Une fois enregistré, il ne pourra plus être modifié.',
  'onboarding.sport.dateFormat': 'JJ/MM/AAAA',
  'onboarding.sport.age': '{count} ans',
  'onboarding.sport.sex': 'Sexe biologique',
  'onboarding.sport.sexHint': 'Pour l’estimation calorique uniquement.',
  'onboarding.sport.weight': 'Poids',
  'onboarding.sport.target': 'Cible',
  'onboarding.sport.training': 'Entraînement',
  'onboarding.sport.experienceHint.BEGINNER': 'J’apprends les mouvements.',
  'onboarding.sport.experienceHint.INTERMEDIATE': 'Je maîtrise les bases.',
  'onboarding.sport.experienceHint.ADVANCED': 'Je planifie mes cycles.',
  'onboarding.sport.weeklySessions': 'Séances par semaine',
  'onboarding.sport.goal': 'Choisir un objectif',
  'onboarding.sport.activity': 'Définir mon niveau d’activité',
  'onboarding.sport.configure': 'À compléter',
  'onboarding.sport.once': '1 séance / sem.',
  'onboarding.sport.weekly': '{count} séances / sem.',
  'onboarding.sport.energy': 'Estimation calorique',
  'onboarding.sport.energyUnit': 'kcal/j',

  'onboarding.review.summaryTitle': 'Votre profil',
  'onboarding.review.units': 'Unités',
  'onboarding.review.birthDate': 'Date de naissance',
  'onboarding.review.height': 'Taille',
  'onboarding.review.weight': 'Poids actuel',
  'onboarding.review.targetWeight': 'Poids cible',
  'onboarding.review.startingWeight':
    'Ce poids servira de point de départ si vous n’avez encore enregistré aucune pesée.',
  'onboarding.review.applyEnergy': 'Utiliser cette estimation pour mon journal',
  'onboarding.review.energyDetails':
    'La répartition initiale est de 30 % de protéines, 40 % de glucides et 30 % de lipides. Vous pourrez la modifier. Si vous avez déjà un objectif, vous le conserverez.',
  'onboarding.review.energyUnavailable':
    'Aucune estimation disponible. Vous pourrez définir un objectif dans le journal.',
  'onboarding.review.notProvided': 'Non renseigné',
  'onboarding.review.frequency': 'Rythme d’entraînement',
  'onboarding.review.oneSession': '1 séance par semaine',
  'onboarding.review.sessionsPerWeek': '{count} séances par semaine',
  'onboarding.review.energyTitle': 'Objectif calorique estimé',
  'onboarding.review.energyFormula': 'Selon la formule de Mifflin-St Jeor',
  'onboarding.review.bmr': 'Métabolisme de base',
  'onboarding.review.tdee': 'Dépense quotidienne',
  'onboarding.review.recommendedCalories': '{value} kcal/j',
  'onboarding.review.dailyAdjustment': 'Ajustement de {value} kcal par jour',
  'onboarding.review.floorNotice':
    'Plancher de prudence appliqué (1 200 kcal/j minimum).',
  'onboarding.review.nonMedicalDisclaimer':
    'Estimation mathématique indicative (Mifflin-St Jeor), sans valeur médicale ni diététique. Consultez un professionnel de santé pour un suivi personnalisé.',
  'onboarding.review.energySkipped':
    'Mesures corporelles non renseignées : aucune estimation calorique calculée. Vous pourrez la configurer plus tard.',

  // Validation & error messages
  'onboarding.error.required': 'Ce champ est obligatoire.',
  'onboarding.error.checkAnswers':
    'Vérifiez les champs signalés avant de continuer.',
  'onboarding.error.birthDateLocal':
    'Saisissez une date valide au format JJ/MM/AAAA (âge entre 10 et 120 ans).',
  'onboarding.error.INVALID_TRAINING_INTEREST': 'Choisissez une pratique.',
  'onboarding.error.INVALID_DISPLAY_NAME':
    'Le nom affiché doit contenir entre 1 et 80 caractères.',
  'onboarding.error.INVALID_USERNAME':
    'Le nom d’utilisateur doit contenir 3 à 32 caractères (a-z, 0-9, _ ou -).',
  'onboarding.error.INVALID_AVATAR_URL':
    'L’adresse d’avatar renseignée est invalide.',
  'onboarding.error.INVALID_BIO': 'La bio ne doit pas dépasser 240 caractères.',
  'onboarding.error.INVALID_ACCOUNT_VISIBILITY':
    'Visibilité du compte invalide.',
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
  'onboarding.start': `Open ${APP_NAME}`,
  'onboarding.edit': 'Edit',
  'onboarding.applyChanges': 'Save changes',
  'onboarding.addSession': 'Add a session per week',
  'onboarding.removeSession': 'Remove a session per week',
  'onboarding.cloudProfile':
    'Your profile will be saved to your account when you finish.',
  'onboarding.optional': 'Optional',
  'onboarding.saving': 'Saving…',
  'onboarding.optionalHint': 'All fields on this step are optional.',

  // Step titles & subtitles (0..5)
  'onboarding.step.IDENTITY.setup': 'Your profile',
  'onboarding.step.IDENTITY.title': 'Identity & Units',
  'onboarding.step.IDENTITY.subtitle':
    'You can change your sports anytime in your profile.',
  'onboarding.step.BODY_METRICS.title': 'Body Metrics',
  'onboarding.step.BODY_METRICS.subtitle':
    'Your birth date, height and weight help estimate your energy needs if you are 18 or older.',
  'onboarding.step.GOALS_ACTIVITY.title': 'Goals & Activity',
  'onboarding.step.GOALS_ACTIVITY.subtitle':
    'Select your main fitness goal and everyday activity level.',
  'onboarding.step.TRAINING_PROFILE.title': 'Training Profile',
  'onboarding.step.TRAINING_PROFILE.subtitle':
    'How many sessions do you plan to do each week?',
  'onboarding.step.DIETARY_ALLERGENS.title': 'Dietary & Allergens',
  'onboarding.step.DIETARY_ALLERGENS.subtitle':
    'Select your eating preferences and any allergens you avoid. You can pick more than one.',
  'onboarding.step.REVIEW.title': 'Review',
  'onboarding.step.REVIEW.subtitle':
    'Check your profile summary before getting started.',

  // Step 0 — Identity & Units
  'onboarding.field.trainingInterest': 'Your sports',
  'onboarding.interest.strength': 'Strength training',
  'onboarding.interest.running': 'Running',
  'onboarding.interest.both': 'Both',
  'onboarding.field.displayName': 'Display name',
  'onboarding.field.displayNamePlaceholder': 'e.g. Alex Runner',
  'onboarding.field.username': 'Username',
  'onboarding.field.optionalUsername': 'Username (optional)',
  'onboarding.field.usernamePlaceholder': 'e.g. alex_runner',
  'onboarding.field.usernameHelp':
    'Use 3–32 characters (a-z, 0-9, _ or -). Your username is final once you finish setup.',
  'onboarding.field.locale': 'Language',
  'onboarding.locale.fr': 'Français',
  'onboarding.locale.en': 'English',
  'onboarding.field.weightUnit': 'Weight',
  'onboarding.field.distanceUnit': 'Distance',
  'onboarding.field.measurementUnit': 'Measurements',

  // Step 1 — Body Metrics
  'onboarding.field.birthDate': 'Birth date (YYYY-MM-DD)',
  'onboarding.field.birthDatePlaceholder': '1995-05-15',
  'onboarding.field.birthDateLocal': 'Birth date (MM/DD/YYYY)',
  'onboarding.field.birthDateLocalPlaceholder': '05/15/1995',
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
  'onboarding.sport.goalShort.FAT_LOSS': 'Fat loss',
  'onboarding.sport.goalShort.MUSCLE_GAIN': 'Muscle gain',
  'onboarding.sport.goalShort.RECOMPOSITION': 'Recomposition',
  'onboarding.field.activityLevel': 'Activity level',
  'onboarding.activity.SEDENTARY': 'Sedentary',
  'onboarding.activity.LIGHT': 'Lightly active',
  'onboarding.activity.MODERATE': 'Moderately active',
  'onboarding.activity.ACTIVE': 'Active',
  'onboarding.activity.VERY_ACTIVE': 'Very active',
  'onboarding.sport.activityHint.pick':
    'Choose the level that best describes your typical day.',
  'onboarding.sport.activityHint.SEDENTARY':
    'You spend most of the day sitting down.',
  'onboarding.sport.activityHint.LIGHT':
    'You take short walks on your commute or while running errands.',
  'onboarding.sport.activityHint.MODERATE':
    'You walk regularly or exercise several times a week.',
  'onboarding.sport.activityHint.ACTIVE':
    'You walk a lot or exercise most days.',
  'onboarding.sport.activityHint.VERY_ACTIVE':
    'You have a physical job or do long, intense workouts.',

  // Step 3 — Training Profile
  'onboarding.field.liftingExperience': 'Lifting experience',
  'onboarding.experience.BEGINNER': 'Beginner',
  'onboarding.experience.INTERMEDIATE': 'Intermediate',
  'onboarding.experience.ADVANCED': 'Advanced',
  'onboarding.field.weeklySessions': 'Weekly sessions (0–14)',
  'onboarding.field.availableEquipment': 'Available equipment',
  'onboarding.field.optionalEquipment': 'Available equipment (optional)',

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
  'onboarding.sport.measures': 'Body measurements',
  'onboarding.sport.usernameLocked': 'Read-only',
  'onboarding.sport.usernameHint':
    'A username is optional. Once saved, it can’t be changed.',
  'onboarding.sport.dateFormat': 'MM/DD/YYYY',
  'onboarding.sport.age': '{count} years old',
  'onboarding.sport.sex': 'Biological sex',
  'onboarding.sport.sexHint': 'Only used to estimate your calorie needs.',
  'onboarding.sport.weight': 'Weight',
  'onboarding.sport.target': 'Target',
  'onboarding.sport.training': 'Training',
  'onboarding.sport.experienceHint.BEGINNER': 'I’m learning the movements.',
  'onboarding.sport.experienceHint.INTERMEDIATE': 'I know the basics well.',
  'onboarding.sport.experienceHint.ADVANCED': 'I plan my training cycles.',
  'onboarding.sport.weeklySessions': 'Sessions per week',
  'onboarding.sport.goal': 'Choose a goal',
  'onboarding.sport.activity': 'Set activity level',
  'onboarding.sport.configure': 'Set up',
  'onboarding.sport.once': '1 session / week',
  'onboarding.sport.weekly': '{count} sessions / week',
  'onboarding.sport.energy': 'Calorie estimate',
  'onboarding.sport.energyUnit': 'kcal/day',

  'onboarding.review.summaryTitle': 'Your Profile',
  'onboarding.review.units': 'Units',
  'onboarding.review.birthDate': 'Birth date',
  'onboarding.review.height': 'Height',
  'onboarding.review.weight': 'Current weight',
  'onboarding.review.targetWeight': 'Target weight',
  'onboarding.review.startingWeight':
    'This will be your starting weight if you have no previous weigh-ins.',
  'onboarding.review.applyEnergy': 'Use this estimate in my diary',
  'onboarding.review.energyDetails':
    'The initial split is 30% protein, 40% carbs and 30% fat. You can adjust it later. If you already have a goal, you’ll keep it.',
  'onboarding.review.energyUnavailable':
    'No estimate available. You can set a goal in your diary later.',
  'onboarding.review.notProvided': 'Not provided',
  'onboarding.review.frequency': 'Training frequency',
  'onboarding.review.oneSession': '1 session per week',
  'onboarding.review.sessionsPerWeek': '{count} sessions per week',
  'onboarding.review.energyTitle': 'Estimated calorie target',
  'onboarding.review.energyFormula': 'Using the Mifflin-St Jeor equation',
  'onboarding.review.bmr': 'Basal metabolic rate',
  'onboarding.review.tdee': 'Daily expenditure',
  'onboarding.review.recommendedCalories': '{value} kcal/day',
  'onboarding.review.dailyAdjustment': 'Daily adjustment of {value} kcal',
  'onboarding.review.floorNotice':
    'Safety floor applied (1,200 kcal/day minimum).',
  'onboarding.review.nonMedicalDisclaimer':
    'Informational mathematical estimate (Mifflin-St Jeor), not medical or dietary advice. Consult a qualified professional for personalized guidance.',
  'onboarding.review.energySkipped':
    'Body metrics were skipped: no calorie estimate computed. You can configure this anytime later.',

  // Validation & error messages
  'onboarding.error.required': 'This field is required.',
  'onboarding.error.checkAnswers':
    'Check the highlighted fields before continuing.',
  'onboarding.error.birthDateLocal':
    'Enter a valid date in MM/DD/YYYY format (age 10–120).',
  'onboarding.error.INVALID_TRAINING_INTEREST': 'Choose your sports.',
  'onboarding.error.INVALID_DISPLAY_NAME':
    'Display name must be between 1 and 80 characters.',
  'onboarding.error.INVALID_USERNAME':
    'Username must be 3–32 characters (a-z, 0-9, _ or -).',
  'onboarding.error.INVALID_AVATAR_URL': 'Avatar URL is invalid.',
  'onboarding.error.INVALID_BIO': 'Bio must be 240 characters or fewer.',
  'onboarding.error.INVALID_ACCOUNT_VISIBILITY': 'Invalid account visibility.',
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
