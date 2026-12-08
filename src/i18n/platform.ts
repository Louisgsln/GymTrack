export const platformFr = {
  // Global search modal (§176, §192, §222, §241)
  'platform.search.title': 'Recherche globale',
  'platform.search.placeholder':
    'Rechercher un exercice, une routine, un aliment, une recette…',
  'platform.search.inputLabel': 'Champ de recherche globale',
  'platform.search.searching': 'Recherche en cours…',
  'platform.search.emptyPrompt':
    'Saisissez un mot-clé pour explorer vos séances, routines, aliments et plans.',
  'platform.search.noResults': 'Aucun résultat pour « {query} ».',
  'platform.search.recentTitle': 'Recherches récentes',
  'platform.search.clearHistory': 'Effacer l’historique',
  'platform.search.close': 'Fermer',
  'platform.search.resultCount': '{count} résultat(s)',
  'platform.search.domain.EXERCISES': 'Exercices',
  'platform.search.domain.ROUTINES': 'Routines',
  'platform.search.domain.WORKOUTS': 'Séances',
  'platform.search.domain.FOODS': 'Aliments',
  'platform.search.domain.RECIPES': 'Recettes',
  'platform.search.domain.SAVED_MEALS': 'Repas enregistrés',
  'platform.search.domain.MEAL_PLANS': 'Plans repas',

  // Share card modal (§239)
  'platform.shareCard.title': 'Carte de partage',
  'platform.shareCard.subtitle':
    'Le poids corporel et les calories sont exclus par défaut. Activez-les uniquement si vous souhaitez les afficher.',
  'platform.shareCard.kind.WORKOUT': 'Séance',
  'platform.shareCard.kind.STREAK': 'Série active',
  'platform.shareCard.kind.PR': 'Record personnel',
  'platform.shareCard.includeWeight': 'Inclure le poids corporel',
  'platform.shareCard.includeCalories': 'Inclure les calories',
  'platform.shareCard.optInOn': 'Inclus',
  'platform.shareCard.optInOff': 'Masqué',
  'platform.shareCard.privacyBadge':
    'Confidentialité : poids et calories masqués par défaut.',
  'platform.shareCard.previewTitle': 'Aperçu de la carte',
  'platform.shareCard.exportAction': 'Partager la carte',
  'platform.shareCard.exportedNotice': 'Carte prête pour le partage.',
  'platform.shareCard.shareError': 'Le partage a échoué. Réessayez.',
  'platform.shareCard.close': 'Fermer',

  // Home personalization sheet (§235, §237)
  'platform.homePrefs.title': 'Personnaliser Aujourd’hui',
  'platform.homePrefs.subtitle':
    'Réorganisez vos cartes et masquez celles qui ne vous servent pas.',
  'platform.homePrefs.cardsSection': 'Cartes de l’écran Aujourd’hui',
  'platform.homePrefs.card.TRAINING': 'Entraînement',
  'platform.homePrefs.card.NUTRITION': 'Nutrition',
  'platform.homePrefs.card.HYDRATION': 'Hydratation',
  'platform.homePrefs.card.ACTIVITY': 'Activité',
  'platform.homePrefs.card.FASTING': 'Jeûne',
  'platform.homePrefs.card.STREAKS': 'Séries',
  'platform.homePrefs.card.PROGRESS': 'Progression',
  'platform.homePrefs.moveUp': 'Monter {card}',
  'platform.homePrefs.moveDown': 'Descendre {card}',
  'platform.homePrefs.hideCard': 'Masquer {card}',
  'platform.homePrefs.showCard': 'Afficher {card}',
  'platform.homePrefs.moveUpShort': 'Monter',
  'platform.homePrefs.moveDownShort': 'Descendre',
  'platform.homePrefs.hideShort': 'Masquer',
  'platform.homePrefs.showShort': 'Afficher',
  'platform.homePrefs.saveError':
    'Impossible d’enregistrer vos préférences pour le moment.',
  'platform.homePrefs.hiddenBadge': 'Masquée',
  'platform.homePrefs.visibleBadge': 'Visible',
  'platform.homePrefs.compactMode': 'Mode compact',
  'platform.homePrefs.compactOn': 'Mode compact : activé',
  'platform.homePrefs.compactOff': 'Mode compact : désactivé',
  'platform.homePrefs.resetDefaults': 'Réinitialiser',
  'platform.homePrefs.save': 'Enregistrer',
  'platform.homePrefs.close': 'Fermer',

  // Dev command palette (§242)
  'platform.devPalette.title': 'Palette développeur',
  'platform.devPalette.badge': 'DEV UNIQUEMENT',
  'platform.devPalette.syncQueueLabel':
    'Opérations en file de synchro : {count}',
  'platform.devPalette.flagsSection': 'Indicateurs de fonctionnalités',
  'platform.devPalette.flagsEmpty': 'Aucun indicateur chargé.',
  'platform.devPalette.flagOn': 'ACTIF',
  'platform.devPalette.flagOff': 'INACTIF',
  'platform.devPalette.jobsSection': 'Tâches d’arrière-plan',
  'platform.devPalette.jobsPending': 'En attente : {count}',
  'platform.devPalette.runJobsAction': 'Exécuter les tâches en attente',
  'platform.devPalette.jobsResult':
    '{processed} traitée(s) ({succeeded} réussie(s), {failed} échouée(s)).',
  'platform.devPalette.deepLinkSection': 'Navigation par lien profond',
  'platform.devPalette.deepLinkLabel': 'URL de lien profond',
  'platform.devPalette.deepLinkPlaceholder': 'gymtrack://diary?date=2026-09-05',
  'platform.devPalette.jumpAction': 'Ouvrir le lien',
  'platform.devPalette.invalidDeepLink':
    'Lien profond invalide. Utilisez gymtrack://<route> ou https://gymtrack.app/<route>.',
  'platform.devPalette.close': 'Fermer',

  // Allergen & dietary non-guarantee disclaimer (§191)
  'platform.allergen.disclaimer':
    'Les informations sur les allergènes sont fournies à titre indicatif uniquement ; vérifiez toujours les étiquettes des produits.',
  'platform.allergen.matchedWarning':
    'Allergènes potentiels détectés : {allergens}.',
  'platform.allergen.noneMatched':
    'Aucun de vos allergènes déclarés n’a été repéré dans les métadonnées disponibles.',
} as const;

export type PlatformMessageKey = keyof typeof platformFr;

export const platformEn: Record<PlatformMessageKey, string> = {
  // Global search modal (§176, §192, §222, §241)
  'platform.search.title': 'Global Search',
  'platform.search.placeholder':
    'Search exercises, routines, workouts, foods, recipes…',
  'platform.search.inputLabel': 'Global search query',
  'platform.search.searching': 'Searching…',
  'platform.search.emptyPrompt':
    'Type a keyword to search across workouts, routines, foods, and meal plans.',
  'platform.search.noResults': 'No results found for "{query}".',
  'platform.search.recentTitle': 'Recent Searches',
  'platform.search.clearHistory': 'Clear History',
  'platform.search.close': 'Close',
  'platform.search.resultCount': '{count} result(s)',
  'platform.search.domain.EXERCISES': 'Exercises',
  'platform.search.domain.ROUTINES': 'Routines',
  'platform.search.domain.WORKOUTS': 'Workouts',
  'platform.search.domain.FOODS': 'Foods',
  'platform.search.domain.RECIPES': 'Recipes',
  'platform.search.domain.SAVED_MEALS': 'Saved Meals',
  'platform.search.domain.MEAL_PLANS': 'Meal Plans',

  // Share card modal (§239)
  'platform.shareCard.title': 'Share Card',
  'platform.shareCard.subtitle':
    'Body weight and calories are excluded by default. Opt in only if you explicitly want them shown.',
  'platform.shareCard.kind.WORKOUT': 'Workout',
  'platform.shareCard.kind.STREAK': 'Streak',
  'platform.shareCard.kind.PR': 'Personal Record',
  'platform.shareCard.includeWeight': 'Include body weight',
  'platform.shareCard.includeCalories': 'Include calories',
  'platform.shareCard.optInOn': 'Included',
  'platform.shareCard.optInOff': 'Excluded',
  'platform.shareCard.privacyBadge':
    'Privacy-first: weight and calories are hidden by default.',
  'platform.shareCard.previewTitle': 'Card Preview',
  'platform.shareCard.exportAction': 'Share Card',
  'platform.shareCard.exportedNotice': 'Share card ready.',
  'platform.shareCard.shareError': 'Sharing failed. Please try again.',
  'platform.shareCard.close': 'Close',

  // Home personalization sheet (§235, §237)
  'platform.homePrefs.title': 'Personalize Today',
  'platform.homePrefs.subtitle':
    'Reorder your cards and hide ones you do not need.',
  'platform.homePrefs.cardsSection': 'Today Cards',
  'platform.homePrefs.card.TRAINING': 'Training',
  'platform.homePrefs.card.NUTRITION': 'Nutrition',
  'platform.homePrefs.card.HYDRATION': 'Hydration',
  'platform.homePrefs.card.ACTIVITY': 'Activity',
  'platform.homePrefs.card.FASTING': 'Fasting',
  'platform.homePrefs.card.STREAKS': 'Streaks',
  'platform.homePrefs.card.PROGRESS': 'Progress',
  'platform.homePrefs.moveUp': 'Move {card} up',
  'platform.homePrefs.moveDown': 'Move {card} down',
  'platform.homePrefs.hideCard': 'Hide {card}',
  'platform.homePrefs.showCard': 'Show {card}',
  'platform.homePrefs.moveUpShort': 'Up',
  'platform.homePrefs.moveDownShort': 'Down',
  'platform.homePrefs.hideShort': 'Hide',
  'platform.homePrefs.showShort': 'Show',
  'platform.homePrefs.saveError': 'Unable to save your preferences right now.',
  'platform.homePrefs.hiddenBadge': 'Hidden',
  'platform.homePrefs.visibleBadge': 'Visible',
  'platform.homePrefs.compactMode': 'Compact Mode',
  'platform.homePrefs.compactOn': 'Compact mode: on',
  'platform.homePrefs.compactOff': 'Compact mode: off',
  'platform.homePrefs.resetDefaults': 'Reset Defaults',
  'platform.homePrefs.save': 'Save',
  'platform.homePrefs.close': 'Close',

  // Dev command palette (§242)
  'platform.devPalette.title': 'Dev Command Palette',
  'platform.devPalette.badge': 'DEV ONLY',
  'platform.devPalette.syncQueueLabel': 'Pending sync queue ops: {count}',
  'platform.devPalette.flagsSection': 'Feature Flags',
  'platform.devPalette.flagsEmpty': 'No feature flags loaded.',
  'platform.devPalette.flagOn': 'ON',
  'platform.devPalette.flagOff': 'OFF',
  'platform.devPalette.jobsSection': 'Background Jobs',
  'platform.devPalette.jobsPending': 'Pending: {count}',
  'platform.devPalette.runJobsAction': 'Run Pending Jobs',
  'platform.devPalette.jobsResult':
    'Processed {processed} ({succeeded} succeeded, {failed} failed).',
  'platform.devPalette.deepLinkSection': 'Deep Link Jump',
  'platform.devPalette.deepLinkLabel': 'Deep link URL',
  'platform.devPalette.deepLinkPlaceholder': 'gymtrack://diary?date=2026-09-05',
  'platform.devPalette.jumpAction': 'Jump to Link',
  'platform.devPalette.invalidDeepLink':
    'Invalid deep link. Use gymtrack://<route> or https://gymtrack.app/<route>.',
  'platform.devPalette.close': 'Close',

  // Allergen & dietary non-guarantee disclaimer (§191)
  'platform.allergen.disclaimer':
    'Allergen information is indicative only; always verify product labels.',
  'platform.allergen.matchedWarning':
    'Potential allergens detected: {allergens}.',
  'platform.allergen.noneMatched':
    'None of your declared allergens were matched in available metadata.',
};

export function tPlatform(
  locale: 'fr' | 'en',
  key: PlatformMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? platformFr[key] : platformEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
