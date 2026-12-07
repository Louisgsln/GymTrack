export const integrationsFr = {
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
  'integrations.provider.HEALTH_CONNECT': 'Health Connect',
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
