export const integrationsFr = {
  'integrations.phone.deleted':
    'Supprimer le relevé suspend son import pour cette journée.',
  'integrations.phone.intro':
    'Orbit lit uniquement les pas des 7 derniers jours et enregistre les totaux dans ton compte Orbit. Aucune donnée n’est écrite dans {provider}.',
  'integrations.phone.priority':
    'Orbit utilise en priorité le total fourni par {provider}. Il peut inclure les pas de ta montre et de ton téléphone.',
  'integrations.phone.garmin': 'Avec ta Garmin',
  'integrations.phone.ios':
    'Dans Santé, ouvre ton profil → Apps et services → Connect. Autorise l’écriture des pas, puis garde Garmin Connect ouvert pendant la synchro de ta montre.',
  'integrations.phone.android':
    'Sur Android 14 ou plus récent, autorise Garmin Connect à écrire les pas dans Santé Connect, puis synchronise ta montre.',
  'integrations.phone.guide': 'Voir le guide Garmin',
  'integrations.phone.go':
    'Expo Go ne peut pas lire tes pas. Installe une version native d’Orbit pour autoriser la lecture depuis {provider}.',
  'integrations.phone.build':
    'Cette version d’Orbit ne contient pas le module de lecture des pas. Installe la nouvelle version de l’application.',
  'integrations.phone.native': 'Version native requise',
  'integrations.phone.connect': 'Autoriser la lecture des pas',
  'integrations.phone.pause': 'Arrêter l’import',
  'integrations.phone.keep':
    'Arrêter l’import conserve ton historique. Tu peux aussi retirer l’autorisation dans {provider}.',
  'integrations.phone.missing':
    'Aucun nouveau total pour aujourd’hui. Vérifie les pas dans {provider} et l’autorisation de lecture d’Orbit.',
  'integrations.phone.paused':
    'L’import des pas du jour est suspendu après la suppression du relevé.',
  'integrations.phone.automatic':
    'Orbit vérifie tes pas à l’ouverture puis toutes les 15 minutes.',
  'integrations.phone.settings': 'Ouvrir Santé Connect',
  'integrations.phone.error.AUTH':
    'Lecture des pas non autorisée. Vérifie les permissions d’Orbit dans {provider}.',
  'integrations.phone.error.UPDATE':
    'Mets à jour Santé Connect pour lire les pas.',
  'integrations.phone.error.UNAVAILABLE':
    '{provider} n’est pas disponible sur cet appareil.',
  'integrations.phone.error.READ':
    'Lecture impossible. Déverrouille le téléphone et vérifie les permissions dans {provider}.',
  'integrations.phone.error.STORAGE':
    'Impossible d’enregistrer la synchronisation sur ce téléphone.',
  'integrations.phone.link':
    'Impossible d’ouvrir ce lien. Vérifie les autorisations dans {provider}.',
  'integrations.garmin.connect': 'Connecter Garmin',
  'integrations.garmin.connected': 'Pas Garmin',
  'integrations.garmin.title': 'Garmin Connect',
  'integrations.garmin.intro':
    'Orbit importe tes pas des 7 derniers jours. Dans Course à pied, tu peux aussi récupérer tes sorties à la demande. Ta clé personnelle est enregistrée dans le stockage sécurisé de ce téléphone.',
  'integrations.garmin.priority':
    'Les pas de Garmin remplacent les saisies manuelles dans le total. Si tu connectes aussi l’app santé du téléphone, son relevé est prioritaire.',
  'integrations.garmin.create': 'Créer ma clé sur Garmin Connect',
  'integrations.garmin.key': 'Clé personnelle Garmin',
  'integrations.garmin.paste': 'Colle ta clé ici',
  'integrations.garmin.auto':
    'Orbit vérifie tes pas toutes les 15 minutes quand l’application est ouverte. Synchronise d’abord ta montre avec Garmin Connect.',
  'integrations.garmin.linked': 'Garmin connecté',
  'integrations.garmin.busy': 'Synchronisation…',
  'integrations.garmin.updated': 'Dernière synchro · {time}',
  'integrations.garmin.today': 'Aujourd’hui · {steps} pas',
  'integrations.garmin.none':
    'Aucun relevé reçu pour aujourd’hui lors de cette synchro.',
  'integrations.garmin.paused':
    'Le relevé Garmin du jour a été supprimé. Orbit utilise les autres saisies de la journée.',
  'integrations.garmin.restore': 'Réimporter les pas du jour',
  'integrations.garmin.sync': 'Synchroniser maintenant',
  'integrations.garmin.disconnect': 'Déconnecter Garmin',
  'integrations.garmin.keep':
    'La déconnexion efface la clé de ce téléphone et conserve les pas et les sorties déjà importés.',
  'integrations.garmin.error.AUTH':
    'Clé refusée ou expirée. Crée une nouvelle clé sur Garmin Connect.',
  'integrations.garmin.error.LIMIT':
    'Garmin limite les demandes. Réessaie un peu plus tard.',
  'integrations.garmin.error.UNAVAILABLE':
    'Garmin est injoignable. Vérifie ta connexion puis réessaie.',
  'integrations.garmin.error.INVALID_DATA':
    'Orbit n’a pas pu lire les relevés transmis par Garmin.',
  'integrations.garmin.error.STORAGE':
    'Impossible d’accéder aux données sur ce téléphone. Déverrouille-le puis réessaie.',
  'integrations.garmin.error.link':
    'Ouvre Garmin Connect sur le Web puis accède à la clé API personnelle dans les réglages.',
  'integrations.garmin.retry': 'Connexion à vérifier',
  'integrations.garmin.excluded': 'Hors total',
  'integrations.garmin.deleted':
    'Si tu supprimes le relevé Garmin, ce jour ne sera plus importé.',
  // Header & privacy banner (§151–§157)
  'integrations.title': 'Intégrations & appareils',
  'integrations.subtitle':
    'Connectez vos plateformes santé, partenaires sportifs, montres et widgets sans jamais partager votre nutrition par défaut.',
  'integrations.privacyBannerTitle': 'Confidentialité par défaut',
  'integrations.privacyBannerBody':
    'La nutrition n’est jamais partagée par défaut avec Strava ou les partenaires externes. Aucun jeton OAuth n’est stocké sur cet appareil.',
  'integrations.nutritionNeverSharedBadge':
    'Nutrition jamais partagée par défaut',

  // Section headings
  'integrations.section.nativeHealth': 'Plateformes santé natives',
  'integrations.section.partners': 'Partenaires sportifs',
  'integrations.section.wearables': 'Montres connectées',
  'integrations.section.widgets': 'Aperçu des widgets',

  // Providers
  'integrations.provider.APPLE_HEALTH': 'Apple Santé',
  'integrations.provider.HEALTH_CONNECT': 'Santé Connect',
  'integrations.provider.STRAVA': 'Strava',
  'integrations.provider.GARMIN': 'Garmin',
  'integrations.provider.FITBIT': 'Fitbit',
  'integrations.provider.SAMSUNG_HEALTH': 'Samsung Health',
  'integrations.provider.APPLE_WATCH': 'Apple Watch',
  'integrations.provider.WEAR_OS': 'Wear OS',

  // Provider descriptions
  'integrations.desc.APPLE_HEALTH':
    'Importez séances et pas depuis HealthKit avec déduplication anti-double comptage.',
  'integrations.desc.HEALTH_CONNECT':
    'Importez séances et pas depuis Android Health Connect sans double comptage.',
  'integrations.desc.STRAVA':
    'Synchronisation d’activités sportives via proxy OAuth serveur. Nutrition exclue.',
  'integrations.desc.GARMIN':
    'Import d’activités Garmin via proxy OAuth serveur. Nutrition exclue.',
  'integrations.desc.FITBIT':
    'Import d’activités Fitbit via proxy OAuth serveur. Nutrition exclue.',
  'integrations.desc.SAMSUNG_HEALTH':
    'Import d’activités Samsung Health via proxy OAuth serveur. Nutrition exclue.',
  'integrations.desc.APPLE_WATCH':
    'Compagnon Apple Watch : séries en cours, minuteur de repos, calories, eau et pas.',
  'integrations.desc.WEAR_OS':
    'Compagnon Wear OS : séries en cours, minuteur de repos, calories, eau et pas.',

  // Honest status badges
  'integrations.status.CONNECTED': 'Connecté',
  'integrations.status.DISCONNECTED': 'Déconnecté',
  'integrations.status.ERROR': 'Erreur',
  'integrations.status.UNAVAILABLE': 'INDISPONIBLE',
  'integrations.status.CONFIG_REQUIRED': 'CONFIGURATION REQUISE',

  // Honest runtime explanations
  'integrations.notice.nativeUnavailable':
    'Module natif indisponible dans cet environnement. Aucune donnée capteur simulée.',
  'integrations.notice.partnerConfigRequired':
    'Proxy OAuth serveur non configuré. Aucun jeton OAuth stocké en local.',
  'integrations.notice.wearableUnavailable':
    'SDK compagnon montre non configuré dans cet environnement.',
  'integrations.notice.lastSynced': 'Dernière synchro : {date}',
  'integrations.notice.neverSynced': 'Jamais synchronisé',
  'integrations.notice.accountLabel': 'Compte : {label}',
  'integrations.notice.scopes': 'Autorisations : {scopes}',

  // Actions
  'integrations.action.connect': 'Connecter {name}',
  'integrations.action.disconnect': 'Déconnecter {name}',
  'integrations.action.sync': 'Synchroniser {name}',

  // Action feedback
  'integrations.feedback.connected': '{name} connecté.',
  'integrations.feedback.disconnected': '{name} déconnecté.',
  'integrations.feedback.synced': '{name} synchronisé.',
  'integrations.feedback.unavailable':
    '{name} est indisponible dans cet environnement.',
  'integrations.feedback.configRequired':
    '{name} nécessite la configuration du proxy OAuth serveur.',
  'integrations.feedback.error':
    'Impossible de terminer l’opération pour {name}. Réessayez.',

  // Watch snapshot preview (§155–§156)
  'integrations.watch.previewTitle': 'Aperçu compagnon montre',
  'integrations.watch.activeWorkout':
    'Séance active : {title} ({done}/{total} séries)',
  'integrations.watch.noActiveWorkout': 'Aucune séance active',
  'integrations.watch.restActive': 'Repos en cours : {seconds} s',
  'integrations.watch.restIdle': 'Minuteur de repos inactif',
  'integrations.watch.nutritionRemaining':
    'Restant : {calories} kcal · {protein} g protéines',
  'integrations.watch.nutritionConsumed':
    'Consommé : {calories} kcal · {protein} g protéines',
  'integrations.watch.hydrationSteps': 'Eau : {waterMl} ml · Pas : {steps}',

  // Widgets preview (§157)
  'integrations.widgets.empty': 'Aucun aperçu de widget chargé.',
  'integrations.widget.CALORIES_MACROS': 'Calories & Macros',
  'integrations.widget.HYDRATION': 'Hydratation',
  'integrations.widget.WORKOUT_STREAK': 'Série d’entraînements',
  'integrations.widget.QUICK_LOG_ACTIONS': 'Actions rapides',
  'integrations.widget.caloriesSummary': '{consumed} / {target} kcal',
  'integrations.widget.caloriesOnly': '{consumed} kcal enregistrées',
  'integrations.widget.macrosSummary':
    'P {protein} g · G {carbs} g · L {fat} g',
  'integrations.widget.hydrationSummary':
    '{consumed} / {goal} ml (reste {remaining} ml)',
  'integrations.widget.streakSummary':
    'Entraînement : {training} j · Journal : {logging} j · Semaine : {week}',
  'integrations.widget.quickAction.START_WORKOUT': 'Démarrer séance',
  'integrations.widget.quickAction.RESUME_WORKOUT': 'Reprendre séance',
  'integrations.widget.quickAction.LOG_FOOD': 'Ajouter aliment',
  'integrations.widget.quickAction.SCAN_BARCODE': 'Scanner code-barres',
  'integrations.widget.quickAction.LOG_WATER': 'Ajouter eau',
} as const;

export type IntegrationsMessageKey = keyof typeof integrationsFr;

export const integrationsEn: Record<IntegrationsMessageKey, string> = {
  'integrations.phone.deleted':
    'Deleting a reading pauses its import for that day.',
  'integrations.phone.intro':
    'Orbit reads only your last 7 days of steps and saves daily totals to your Orbit account. Nothing is written to {provider}.',
  'integrations.phone.priority':
    'The {provider} total takes priority. It may include steps from your watch and phone.',
  'integrations.phone.garmin': 'Using a Garmin watch',
  'integrations.phone.ios':
    'In Health, open your profile → Apps and Services → Connect. Allow Connect to write steps, then keep Garmin Connect open while your watch syncs.',
  'integrations.phone.android':
    'On Android 14 or later, let Garmin Connect write your steps to Health Connect, then sync your watch.',
  'integrations.phone.guide': 'Open Garmin guide',
  'integrations.phone.go':
    'Expo Go cannot read your steps. Install a native build of Orbit to allow access to {provider}.',
  'integrations.phone.build':
    'This version of Orbit does not include step tracking. Install the latest app build.',
  'integrations.phone.native': 'Native build required',
  'integrations.phone.connect': 'Allow step access',
  'integrations.phone.pause': 'Stop importing',
  'integrations.phone.keep':
    'Stopping imports keeps your history. You can also revoke access in {provider}.',
  'integrations.phone.missing':
    'No new reading for today. Check steps in {provider} and make sure Orbit can read them.',
  'integrations.phone.paused':
    'Today’s reading was deleted and its import is paused.',
  'integrations.phone.automatic':
    'Steps are checked on launch and every 15 minutes while Orbit is open.',
  'integrations.phone.settings': 'Open Health Connect',
  'integrations.phone.error.AUTH':
    'Step access denied. Check Orbit permissions in {provider}.',
  'integrations.phone.error.UPDATE': 'Update Health Connect to read steps.',
  'integrations.phone.error.UNAVAILABLE':
    '{provider} is unavailable on this device.',
  'integrations.phone.error.READ':
    'Could not read steps. Unlock your phone and check access in {provider}.',
  'integrations.phone.error.STORAGE': 'Could not save your sync on this phone.',
  'integrations.phone.link':
    'Could not open this link. Check permissions in {provider}.',
  'integrations.garmin.connect': 'Connect Garmin',
  'integrations.garmin.connected': 'Garmin steps',
  'integrations.garmin.title': 'Garmin Connect',
  'integrations.garmin.intro':
    'Orbit imports your last 7 days of steps. You can also retrieve your runs on demand from Running. Your personal key is saved in secure storage on this phone.',
  'integrations.garmin.priority':
    'Garmin steps replace manual steps in your total. Your phone’s health app takes priority if connected and providing data.',
  'integrations.garmin.create': 'Create my key on Garmin Connect',
  'integrations.garmin.key': 'Garmin personal key',
  'integrations.garmin.paste': 'Paste your key here',
  'integrations.garmin.auto':
    'Orbit checks your steps every 15 minutes while the app is open. Sync your watch with Garmin Connect first.',
  'integrations.garmin.linked': 'Garmin connected',
  'integrations.garmin.busy': 'Syncing…',
  'integrations.garmin.updated': 'Last sync · {time}',
  'integrations.garmin.today': 'Today · {steps} steps',
  'integrations.garmin.none': 'No reading received for today during this sync.',
  'integrations.garmin.paused':
    'Today’s Garmin reading was deleted. Orbit uses other entries for this day.',
  'integrations.garmin.restore': 'Reimport today’s steps',
  'integrations.garmin.sync': 'Sync now',
  'integrations.garmin.disconnect': 'Disconnect Garmin',
  'integrations.garmin.keep':
    'Disconnecting removes the key from this phone and keeps previously imported steps and runs.',
  'integrations.garmin.error.AUTH':
    'Key rejected or expired. Create a new personal key in Garmin Connect.',
  'integrations.garmin.error.LIMIT':
    'Garmin is limiting requests. Try again later.',
  'integrations.garmin.error.UNAVAILABLE':
    'Garmin is unavailable. Check your connection and try again.',
  'integrations.garmin.error.INVALID_DATA':
    'Orbit could not read the data provided by Garmin.',
  'integrations.garmin.error.STORAGE':
    'Unable to access data on this phone. Unlock it and try again.',
  'integrations.garmin.error.link':
    'Open Garmin Connect on the web and find your personal API key in settings.',
  'integrations.garmin.retry': 'Check connection',
  'integrations.garmin.excluded': 'Not counted',
  'integrations.garmin.deleted':
    'If you delete the Garmin reading, that day will no longer be imported.',
  // Header & privacy banner (§151–§157)
  'integrations.title': 'Integrations & Devices',
  'integrations.subtitle':
    'Connect health platforms, fitness partners, watches, and widgets while keeping nutrition private by default.',
  'integrations.privacyBannerTitle': 'Private by Default',
  'integrations.privacyBannerBody':
    'Nutrition is never shared by default with Strava or external partners. Zero OAuth tokens are stored on this device.',
  'integrations.nutritionNeverSharedBadge': 'Nutrition never shared by default',

  // Section headings
  'integrations.section.nativeHealth': 'Native Health Platforms',
  'integrations.section.partners': 'Partner Integrations',
  'integrations.section.wearables': 'Wearables',
  'integrations.section.widgets': 'Widgets Preview',

  // Providers
  'integrations.provider.APPLE_HEALTH': 'Apple Health',
  'integrations.provider.HEALTH_CONNECT': 'Health Connect',
  'integrations.provider.STRAVA': 'Strava',
  'integrations.provider.GARMIN': 'Garmin',
  'integrations.provider.FITBIT': 'Fitbit',
  'integrations.provider.SAMSUNG_HEALTH': 'Samsung Health',
  'integrations.provider.APPLE_WATCH': 'Apple Watch',
  'integrations.provider.WEAR_OS': 'Wear OS',

  // Provider descriptions
  'integrations.desc.APPLE_HEALTH':
    'Import workouts and steps from HealthKit with anti-double-counting deduplication.',
  'integrations.desc.HEALTH_CONNECT':
    'Import workouts and steps from Android Health Connect without double-counting.',
  'integrations.desc.STRAVA':
    'Sync workout activities through a server OAuth proxy. Nutrition is never shared.',
  'integrations.desc.GARMIN':
    'Import Garmin activities through a server OAuth proxy. Nutrition is never shared.',
  'integrations.desc.FITBIT':
    'Import Fitbit activities through a server OAuth proxy. Nutrition is never shared.',
  'integrations.desc.SAMSUNG_HEALTH':
    'Import Samsung Health activities through a server OAuth proxy. Nutrition is never shared.',
  'integrations.desc.APPLE_WATCH':
    'Apple Watch companion: active workout sets, rest timer, calories, water, and steps.',
  'integrations.desc.WEAR_OS':
    'Wear OS companion: active workout sets, rest timer, calories, water, and steps.',

  // Honest status badges
  'integrations.status.CONNECTED': 'Connected',
  'integrations.status.DISCONNECTED': 'Disconnected',
  'integrations.status.ERROR': 'Error',
  'integrations.status.UNAVAILABLE': 'UNAVAILABLE',
  'integrations.status.CONFIG_REQUIRED': 'CONFIG_REQUIRED',

  // Honest runtime explanations
  'integrations.notice.nativeUnavailable':
    'Native SDK is unavailable in this runtime. Zero simulated sensor data.',
  'integrations.notice.partnerConfigRequired':
    'Server OAuth proxy is not configured. Zero OAuth tokens stored locally.',
  'integrations.notice.wearableUnavailable':
    'Companion watch SDK is unavailable in this runtime.',
  'integrations.notice.lastSynced': 'Last synced: {date}',
  'integrations.notice.neverSynced': 'Never synced',
  'integrations.notice.accountLabel': 'Account: {label}',
  'integrations.notice.scopes': 'Scopes: {scopes}',

  // Actions
  'integrations.action.connect': 'Connect {name}',
  'integrations.action.disconnect': 'Disconnect {name}',
  'integrations.action.sync': 'Sync {name}',

  // Action feedback
  'integrations.feedback.connected': '{name} connected.',
  'integrations.feedback.disconnected': '{name} disconnected.',
  'integrations.feedback.synced': '{name} synced.',
  'integrations.feedback.unavailable': '{name} is unavailable in this runtime.',
  'integrations.feedback.configRequired':
    '{name} requires server OAuth proxy configuration.',
  'integrations.feedback.error':
    'Could not complete action for {name}. Please try again.',

  // Watch snapshot preview (§155–§156)
  'integrations.watch.previewTitle': 'Watch Companion Preview',
  'integrations.watch.activeWorkout':
    'Active workout: {title} ({done}/{total} sets)',
  'integrations.watch.noActiveWorkout': 'No active workout',
  'integrations.watch.restActive': 'Rest timer active: {seconds}s',
  'integrations.watch.restIdle': 'Rest timer idle',
  'integrations.watch.nutritionRemaining':
    'Remaining: {calories} kcal · {protein}g protein',
  'integrations.watch.nutritionConsumed':
    'Consumed: {calories} kcal · {protein}g protein',
  'integrations.watch.hydrationSteps': 'Water: {waterMl} ml · Steps: {steps}',

  // Widgets preview (§157)
  'integrations.widgets.empty': 'No widget preview loaded.',
  'integrations.widget.CALORIES_MACROS': 'Calories & Macros',
  'integrations.widget.HYDRATION': 'Hydration',
  'integrations.widget.WORKOUT_STREAK': 'Workout Streak',
  'integrations.widget.QUICK_LOG_ACTIONS': 'Quick Log Actions',
  'integrations.widget.caloriesSummary': '{consumed} / {target} kcal',
  'integrations.widget.caloriesOnly': '{consumed} kcal logged',
  'integrations.widget.macrosSummary': 'P {protein}g · C {carbs}g · F {fat}g',
  'integrations.widget.hydrationSummary':
    '{consumed} / {goal} ml ({remaining} ml left)',
  'integrations.widget.streakSummary':
    'Training: {training}d · Logging: {logging}d · This week: {week}',
  'integrations.widget.quickAction.START_WORKOUT': 'Start workout',
  'integrations.widget.quickAction.RESUME_WORKOUT': 'Resume workout',
  'integrations.widget.quickAction.LOG_FOOD': 'Log food',
  'integrations.widget.quickAction.SCAN_BARCODE': 'Scan barcode',
  'integrations.widget.quickAction.LOG_WATER': 'Log water',
};

export function tIntegrations(
  locale: 'fr' | 'en',
  key: IntegrationsMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? integrationsFr[key] : integrationsEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
