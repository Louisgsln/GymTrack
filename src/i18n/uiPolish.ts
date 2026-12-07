export const uiPolishFr = {
  // Today discovery tips & customizable cards
  'uiPolish.today.discovery.badge': 'Découverte',
  'uiPolish.today.discovery.dismiss': 'Ignorer',
  'uiPolish.today.progressCard.title': 'Progression',
  'uiPolish.today.progressCard.latestWeight': 'Dernier poids : {weight} kg',
  'uiPolish.today.progressCard.noWeight': 'Aucune pesée enregistrée',

  // Allergen non-guarantee warnings (§191)
  'uiPolish.allergen.warningTitle': 'Alerte allergènes détectée',
  'uiPolish.allergen.matchedLabel': 'Allergènes concernés : {list}',
  'uiPolish.allergen.disclaimerLabel': 'Avertissement',
  'uiPolish.allergen.tag.dairy': 'Produits laitiers',
  'uiPolish.allergen.tag.eggs': 'Œufs',
  'uiPolish.allergen.tag.gluten': 'Gluten',
  'uiPolish.allergen.tag.peanuts': 'Arachides',
  'uiPolish.allergen.tag.tree_nuts': 'Fruits à coque',
  'uiPolish.allergen.tag.soy': 'Soja',
  'uiPolish.allergen.tag.fish': 'Poisson',
  'uiPolish.allergen.tag.shellfish': 'Crustacés',
  'uiPolish.allergen.tag.sesame': 'Sésame',

  // Custom fasting protocol inputs (§102)
  'uiPolish.fasting.customFastingHours': 'Heures de jeûne (1–24)',
  'uiPolish.fasting.customEatingHours': 'Fenêtre alimentaire (0–23)',
  'uiPolish.fasting.customHint': 'Total jeûne + alimentation ≤ 24 h.',
  'uiPolish.fasting.customValidationError':
    'Saisissez des heures valides : jeûne 1–24 h, alimentation 0–23 h, total ≤ 24 h.',

  // Social feed 4-reaction selector (§139, §143, §223)
  'uiPolish.social.reaction.LIKE': 'J’aime',
  'uiPolish.social.reaction.FIRE': 'Feu',
  'uiPolish.social.reaction.CLAP': 'Bravo',
  'uiPolish.social.reaction.STRONG': 'Costaud',
  'uiPolish.social.reaction.aria': 'Réaction {reaction}',

  // Social shared diary lookup (§140–§142)
  'uiPolish.social.shareLookup.title': 'Consulter un journal partagé',
  'uiPolish.social.shareLookup.subtitle':
    'Saisissez un jeton de partage et une date pour consulter le journal autorisé et copier un repas.',
  'uiPolish.social.shareLookup.tokenLabel': 'Jeton du lien de partage',
  'uiPolish.social.shareLookup.tokenPlaceholder': 'ex. gt_share_…',
  'uiPolish.social.shareLookup.dateLabel': 'Date du journal (AAAA-MM-JJ)',
  'uiPolish.social.shareLookup.loadButton': 'Ouvrir le journal partagé',
  'uiPolish.social.shareLookup.loading': 'Chargement…',
  'uiPolish.social.shareLookup.useLastToken': 'Utiliser le dernier lien créé',
  'uiPolish.social.shareLookup.emptyTokenError':
    'Saisissez un jeton de partage valide.',
  'uiPolish.social.shareLookup.invalidDateError':
    'Saisissez une date valide au format AAAA-MM-JJ.',

  // Social peer comparison loader (§149)
  'uiPolish.social.comparison.loaderTitle': 'Comparer avec un partenaire',
  'uiPolish.social.comparison.loaderSubtitle':
    'Sélectionnez un abonnement ou saisissez un partenaire ayant activé l’option comparaison.',
  'uiPolish.social.comparison.peerNameLabel': 'Nom du partenaire',
  'uiPolish.social.comparison.peerNamePlaceholder': 'ex. Alex',
  'uiPolish.social.comparison.peerOptInToggle':
    'Partenaire inscrit aux comparaisons',
  'uiPolish.social.comparison.compareButton': 'Charger la comparaison',
  'uiPolish.social.comparison.followingLabel': 'Abonnements suivis',
  'uiPolish.social.comparison.noFollowing':
    'Aucun abonnement local pour le moment — utilisez le sélecteur manuel ci-dessous.',
} as const;

export type UiPolishKey = keyof typeof uiPolishFr;

export const uiPolishEn: Record<UiPolishKey, string> = {
  // Today discovery tips & customizable cards
  'uiPolish.today.discovery.badge': 'Discovery tip',
  'uiPolish.today.discovery.dismiss': 'Dismiss',
  'uiPolish.today.progressCard.title': 'Progress',
  'uiPolish.today.progressCard.latestWeight': 'Latest weight: {weight} kg',
  'uiPolish.today.progressCard.noWeight': 'No weight logged yet',

  // Allergen non-guarantee warnings (§191)
  'uiPolish.allergen.warningTitle': 'Allergen warning detected',
  'uiPolish.allergen.matchedLabel': 'Matched allergens: {list}',
  'uiPolish.allergen.disclaimerLabel': 'Notice',
  'uiPolish.allergen.tag.dairy': 'Dairy',
  'uiPolish.allergen.tag.eggs': 'Eggs',
  'uiPolish.allergen.tag.gluten': 'Gluten',
  'uiPolish.allergen.tag.peanuts': 'Peanuts',
  'uiPolish.allergen.tag.tree_nuts': 'Tree nuts',
  'uiPolish.allergen.tag.soy': 'Soy',
  'uiPolish.allergen.tag.fish': 'Fish',
  'uiPolish.allergen.tag.shellfish': 'Shellfish',
  'uiPolish.allergen.tag.sesame': 'Sesame',

  // Custom fasting protocol inputs (§102)
  'uiPolish.fasting.customFastingHours': 'Fasting hours (1–24)',
  'uiPolish.fasting.customEatingHours': 'Eating window hours (0–23)',
  'uiPolish.fasting.customHint': 'Total fasting + eating hours must be ≤ 24h.',
  'uiPolish.fasting.customValidationError':
    'Enter valid hours: fasting 1–24h, eating 0–23h, total ≤ 24h.',

  // Social feed 4-reaction selector (§139, §143, §223)
  'uiPolish.social.reaction.LIKE': 'Like',
  'uiPolish.social.reaction.FIRE': 'Fire',
  'uiPolish.social.reaction.CLAP': 'Clap',
  'uiPolish.social.reaction.STRONG': 'Strong',
  'uiPolish.social.reaction.aria': 'React with {reaction}',

  // Social shared diary lookup (§140–§142)
  'uiPolish.social.shareLookup.title': 'Inspect a shared diary',
  'uiPolish.social.shareLookup.subtitle':
    'Enter a share link token and date to inspect an authorized diary and copy a meal.',
  'uiPolish.social.shareLookup.tokenLabel': 'Share link token',
  'uiPolish.social.shareLookup.tokenPlaceholder': 'e.g. gt_share_…',
  'uiPolish.social.shareLookup.dateLabel': 'Diary date (YYYY-MM-DD)',
  'uiPolish.social.shareLookup.loadButton': 'Load shared diary',
  'uiPolish.social.shareLookup.loading': 'Loading…',
  'uiPolish.social.shareLookup.useLastToken': 'Use last created token',
  'uiPolish.social.shareLookup.emptyTokenError':
    'Enter a valid share link token.',
  'uiPolish.social.shareLookup.invalidDateError':
    'Enter a valid YYYY-MM-DD date.',

  // Social peer comparison loader (§149)
  'uiPolish.social.comparison.loaderTitle': 'Compare with a peer',
  'uiPolish.social.comparison.loaderSubtitle':
    'Select someone you follow or enter a peer who opted in to comparisons.',
  'uiPolish.social.comparison.peerNameLabel': 'Peer display name',
  'uiPolish.social.comparison.peerNamePlaceholder': 'e.g. Alex',
  'uiPolish.social.comparison.peerOptInToggle': 'Peer opted into comparisons',
  'uiPolish.social.comparison.compareButton': 'Load comparison',
  'uiPolish.social.comparison.followingLabel': 'Followed peers',
  'uiPolish.social.comparison.noFollowing':
    'No local follows yet — use the manual peer selector below.',
};

export function tUiPolish(
  locale: 'fr' | 'en',
  key: UiPolishKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? uiPolishFr[key] : uiPolishEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
