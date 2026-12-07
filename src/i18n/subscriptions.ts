export const subscriptionsFr = {
  // Header & Current Plan (§158–§160)
  'subscriptions.title': 'Abonnement & Fonctionnalités',
  'subscriptions.subtitle':
    'Consultez votre formule active, vos droits vérifiés par le serveur et l’état de chaque fonctionnalité.',
  'subscriptions.currentPlanTitle': 'Formule actuelle',
  'subscriptions.tierLabel': 'Formule : {tier}',
  'subscriptions.effectiveTierLabel': 'Niveau actif : {tier}',
  'subscriptions.tier.FREE': 'Gratuit',
  'subscriptions.tier.PRO': 'Pro',
  'subscriptions.tier.PRO_PLUS': 'Pro+',
  'subscriptions.statusLabel': 'Statut : {status}',
  'subscriptions.status.ACTIVE': 'Actif',
  'subscriptions.status.TRIALING': 'Essai gratuit',
  'subscriptions.status.GRACE_PERIOD': 'Période de grâce',
  'subscriptions.status.EXPIRED': 'Expiré',
  'subscriptions.status.CANCELLED': 'Annulé',
  'subscriptions.providerLabel': 'Fournisseur : {provider}',
  'subscriptions.provider.NONE': 'Aucun (formule gratuite locale)',
  'subscriptions.provider.APP_STORE': 'App Store',
  'subscriptions.provider.PLAY_STORE': 'Google Play',
  'subscriptions.provider.STRIPE': 'Stripe',
  'subscriptions.provider.SERVER_GRANT': 'Attribution serveur',
  'subscriptions.syntheticDefaultNote':
    'Aucun abonnement payant synchronisé : formule gratuite par défaut appliquée.',
  'subscriptions.verifiedAt': 'Dernière vérification serveur : {date}',
  'subscriptions.periodEnd': 'Fin de période en cours : {date}',
  'subscriptions.cancelAtPeriodEnd':
    'Renouvellement désactivé — l’abonnement prendra fin à l’échéance.',

  // Server verification security notice (§158, §160)
  'subscriptions.verificationTitle': 'Vérification serveur obligatoire',
  'subscriptions.verificationNotice':
    'Les abonnements payants et droits associés sont vérifiés exclusivement côté serveur et reçus en lecture seule. L’application n’accorde jamais de formule payante localement sans preuve serveur.',

  // Honest CONFIG_REQUIRED banner (§160, §248)
  'subscriptions.configRequiredTitle': 'Facturation boutique non configurée',
  'subscriptions.configRequiredBadge': 'CONFIG_REQUIRED',
  'subscriptions.configRequiredBody':
    'L’intégration de facturation vérifiée côté serveur (RevenueCat / App Store / Play Billing) n’est pas encore configurée dans cet environnement. Aucun achat payant en direct ne peut être finalisé pour le moment.',

  // Offerings & Purchase / Restore actions (§160)
  'subscriptions.offeringsTitle': 'Offres disponibles',
  'subscriptions.offeringsEmpty':
    'Aucune offre facturable disponible pour le moment.',
  'subscriptions.period.MONTHLY': 'Mensuel',
  'subscriptions.period.ANNUAL': 'Annuel',
  'subscriptions.trialDays': '{days} jours d’essai',
  'subscriptions.purchaseAction': 'Choisir {tier} ({price})',
  'subscriptions.purchasing': 'Traitement…',
  'subscriptions.restoreAction': 'Restaurer les achats',
  'subscriptions.restoring': 'Restauration…',
  'subscriptions.purchaseResult.PENDING_SERVER_VERIFICATION':
    'Reçu transmis : en attente de vérification serveur avant activation.',
  'subscriptions.purchaseResult.CANCELLED': 'Achat annulé.',
  'subscriptions.purchaseResult.CONFIG_REQUIRED':
    'Configuration de la facturation requise : aucun droit local n’a été accordé.',
  'subscriptions.purchaseResult.UNAVAILABLE':
    'Le service de facturation est temporairement indisponible.',
  'subscriptions.restoreResult.PENDING_SERVER_VERIFICATION':
    'Achats transmis : synchronisation de la vérification serveur en attente.',
  'subscriptions.restoreResult.NO_PURCHASES_FOUND':
    'Aucun achat antérieur trouvé pour ce compte boutique.',
  'subscriptions.restoreResult.CONFIG_REQUIRED':
    'Restauration indisponible : la facturation serveur n’est pas encore configurée.',
  'subscriptions.restoreResult.UNAVAILABLE':
    'Impossible de contacter la boutique pour le moment.',

  // Feature Flags comparison across all 10 flags (§159)
  'subscriptions.featuresTitle': 'Comparatif des fonctionnalités',
  'subscriptions.featuresCount': '{enabled} / {total} actives',
  'subscriptions.featureState.enabled': 'Actif',
  'subscriptions.featureState.disabled': 'Verrouillé',
  'subscriptions.minTierBadge': 'Dès {tier}',
  'subscriptions.flag.MEAL_SCAN.name': 'Scan photo de repas',
  'subscriptions.flag.MEAL_SCAN.desc':
    'Reconnaissance assistée des repas avec confirmation avant ajout au journal.',
  'subscriptions.flag.VOICE_LOGGING.name': 'Saisie vocale & texte libre',
  'subscriptions.flag.VOICE_LOGGING.desc':
    'Enregistrement rapide des repas par dictée ou texte naturel.',
  'subscriptions.flag.MEAL_PLANNER.name': 'Planificateur de repas',
  'subscriptions.flag.MEAL_PLANNER.desc':
    'Génération de plans hebdomadaires et liste de courses agrégée.',
  'subscriptions.flag.ADVANCED_ANALYTICS.name': 'Analytique avancée',
  'subscriptions.flag.ADVANCED_ANALYTICS.desc':
    'Tendances détaillées des nutriments, volumes et contributeurs alimentaires.',
  'subscriptions.flag.UNLIMITED_ROUTINES.name': 'Routines illimitées',
  'subscriptions.flag.UNLIMITED_ROUTINES.desc':
    'Créez et organisez un nombre illimité de routines et programmes.',
  'subscriptions.flag.DATA_EXPORT.name': 'Export de données (RGPD)',
  'subscriptions.flag.DATA_EXPORT.desc':
    'Export complet JSON/CSV et rapport imprimable toujours inclus en Gratuit.',
  'subscriptions.flag.SOCIAL_LEADERBOARDS.name': 'Classements communautaires',
  'subscriptions.flag.SOCIAL_LEADERBOARDS.desc':
    'Classements amis et défis globaux volontaires respectueux de la vie privée.',
  'subscriptions.flag.HEALTH_INTEGRATIONS.name': 'Intégrations santé & montres',
  'subscriptions.flag.HEALTH_INTEGRATIONS.desc':
    'Connexion aux plateformes santé et appareils compatibles.',
  'subscriptions.flag.GLP1_TRACKING.name': 'Suivi GLP-1 & effets secondaires',
  'subscriptions.flag.GLP1_TRACKING.desc':
    'Journal optionnel privé des prises et effets secondaires.',
  'subscriptions.flag.WEB_COMPANION.name': 'Compagnon Web',
  'subscriptions.flag.WEB_COMPANION.desc':
    'Accès synchronisé depuis navigateur pour journal, progrès et rapports.',

  // Evaluation reasons (§159)
  'subscriptions.reason.KILL_SWITCH': 'Désactivé temporairement (kill-switch)',
  'subscriptions.reason.SERVER_ENTITLEMENT': 'Activé par droit serveur',
  'subscriptions.reason.SERVER_ENTITLEMENT_DISABLED':
    'Désactivé par droit serveur',
  'subscriptions.reason.ENTITLEMENT_EXPIRED': 'Droit serveur expiré',
  'subscriptions.reason.SUBSCRIPTION_PRO': 'Inclus avec Pro',
  'subscriptions.reason.SUBSCRIPTION_PRO_PLUS': 'Inclus avec Pro+',
  'subscriptions.reason.TIER_DEFAULT_FREE': 'Inclus en Gratuit',
  'subscriptions.reason.SUBSCRIPTION_INACTIVE': 'Abonnement inactif ou expiré',
  'subscriptions.reason.TIER_REQUIRED': 'Requiert une formule supérieure',
  'subscriptions.reason.ROLLOUT_EXCLUDED': 'Déploiement progressif en cours',
} as const;

export type SubscriptionMessageKey = keyof typeof subscriptionsFr;

export const subscriptionsEn: Record<SubscriptionMessageKey, string> = {
  // Header & Current Plan (§158–§160)
  'subscriptions.title': 'Subscription & Features',
  'subscriptions.subtitle':
    'Review your active tier, server-verified entitlements, and live status for every feature.',
  'subscriptions.currentPlanTitle': 'Current Plan',
  'subscriptions.tierLabel': 'Plan: {tier}',
  'subscriptions.effectiveTierLabel': 'Effective tier: {tier}',
  'subscriptions.tier.FREE': 'Free',
  'subscriptions.tier.PRO': 'Pro',
  'subscriptions.tier.PRO_PLUS': 'Pro+',
  'subscriptions.statusLabel': 'Status: {status}',
  'subscriptions.status.ACTIVE': 'Active',
  'subscriptions.status.TRIALING': 'Trialing',
  'subscriptions.status.GRACE_PERIOD': 'Grace Period',
  'subscriptions.status.EXPIRED': 'Expired',
  'subscriptions.status.CANCELLED': 'Cancelled',
  'subscriptions.providerLabel': 'Provider: {provider}',
  'subscriptions.provider.NONE': 'None (local free tier)',
  'subscriptions.provider.APP_STORE': 'App Store',
  'subscriptions.provider.PLAY_STORE': 'Google Play',
  'subscriptions.provider.STRIPE': 'Stripe',
  'subscriptions.provider.SERVER_GRANT': 'Server Grant',
  'subscriptions.syntheticDefaultNote':
    'No paid subscription synced: default Free tier is active.',
  'subscriptions.verifiedAt': 'Last server verification: {date}',
  'subscriptions.periodEnd': 'Current period ends: {date}',
  'subscriptions.cancelAtPeriodEnd':
    'Auto-renew disabled — subscription ends at period close.',

  // Server verification security notice (§158, §160)
  'subscriptions.verificationTitle': 'Server Verification Required',
  'subscriptions.verificationNotice':
    'Paid subscriptions and entitlements are verified exclusively on the server and pulled read-only. The app never self-grants paid tiers locally without server verification.',

  // Honest CONFIG_REQUIRED banner (§160, §248)
  'subscriptions.configRequiredTitle': 'Store Billing Not Configured',
  'subscriptions.configRequiredBadge': 'CONFIG_REQUIRED',
  'subscriptions.configRequiredBody':
    'Server-verified store billing (RevenueCat / App Store / Play Billing) is not yet configured in this environment. Live paid purchases cannot be completed yet.',

  // Offerings & Purchase / Restore actions (§160)
  'subscriptions.offeringsTitle': 'Available Plans',
  'subscriptions.offeringsEmpty': 'No purchasable offerings available yet.',
  'subscriptions.period.MONTHLY': 'Monthly',
  'subscriptions.period.ANNUAL': 'Annual',
  'subscriptions.trialDays': '{days}-day trial',
  'subscriptions.purchaseAction': 'Select {tier} ({price})',
  'subscriptions.purchasing': 'Processing…',
  'subscriptions.restoreAction': 'Restore Purchases',
  'subscriptions.restoring': 'Restoring…',
  'subscriptions.purchaseResult.PENDING_SERVER_VERIFICATION':
    'Receipt submitted: awaiting server verification before activation.',
  'subscriptions.purchaseResult.CANCELLED': 'Purchase cancelled.',
  'subscriptions.purchaseResult.CONFIG_REQUIRED':
    'Billing configuration required: no local entitlement was granted.',
  'subscriptions.purchaseResult.UNAVAILABLE':
    'Billing service is temporarily unavailable.',
  'subscriptions.restoreResult.PENDING_SERVER_VERIFICATION':
    'Purchases submitted: awaiting server verification sync.',
  'subscriptions.restoreResult.NO_PURCHASES_FOUND':
    'No prior purchases found for this store account.',
  'subscriptions.restoreResult.CONFIG_REQUIRED':
    'Restore unavailable: server-verified billing is not configured yet.',
  'subscriptions.restoreResult.UNAVAILABLE':
    'Unable to reach the billing store right now.',

  // Feature Flags comparison across all 10 flags (§159)
  'subscriptions.featuresTitle': 'Feature Comparison',
  'subscriptions.featuresCount': '{enabled} / {total} active',
  'subscriptions.featureState.enabled': 'Active',
  'subscriptions.featureState.disabled': 'Locked',
  'subscriptions.minTierBadge': '{tier}+',
  'subscriptions.flag.MEAL_SCAN.name': 'Photo Meal Scan',
  'subscriptions.flag.MEAL_SCAN.desc':
    'Assisted meal photo logging with review before saving to your diary.',
  'subscriptions.flag.VOICE_LOGGING.name': 'Voice & Free-Text Logging',
  'subscriptions.flag.VOICE_LOGGING.desc':
    'Fast meal logging from dictation or natural text input.',
  'subscriptions.flag.MEAL_PLANNER.name': 'Meal Planner',
  'subscriptions.flag.MEAL_PLANNER.desc':
    'Weekly meal plan generation with aggregated grocery lists.',
  'subscriptions.flag.ADVANCED_ANALYTICS.name': 'Advanced Analytics',
  'subscriptions.flag.ADVANCED_ANALYTICS.desc':
    'Detailed nutrient trends, training volume, and top food contributors.',
  'subscriptions.flag.UNLIMITED_ROUTINES.name': 'Unlimited Routines',
  'subscriptions.flag.UNLIMITED_ROUTINES.desc':
    'Create and organize unlimited custom routines and programs.',
  'subscriptions.flag.DATA_EXPORT.name': 'Data Export (GDPR)',
  'subscriptions.flag.DATA_EXPORT.desc':
    'Full JSON/CSV export and printable report always included in Free.',
  'subscriptions.flag.SOCIAL_LEADERBOARDS.name': 'Community Leaderboards',
  'subscriptions.flag.SOCIAL_LEADERBOARDS.desc':
    'Friends leaderboards and opt-in privacy-safe global challenges.',
  'subscriptions.flag.HEALTH_INTEGRATIONS.name': 'Health & Wearable Sync',
  'subscriptions.flag.HEALTH_INTEGRATIONS.desc':
    'Connect supported health platforms and wearable devices.',
  'subscriptions.flag.GLP1_TRACKING.name': 'GLP-1 & Side-Effect Tracking',
  'subscriptions.flag.GLP1_TRACKING.desc':
    'Optional private log for medication doses and side effects.',
  'subscriptions.flag.WEB_COMPANION.name': 'Web Companion',
  'subscriptions.flag.WEB_COMPANION.desc':
    'Synced desktop browser access for diary, progress, and reports.',

  // Evaluation reasons (§159)
  'subscriptions.reason.KILL_SWITCH': 'Temporarily disabled (kill-switch)',
  'subscriptions.reason.SERVER_ENTITLEMENT': 'Enabled by server entitlement',
  'subscriptions.reason.SERVER_ENTITLEMENT_DISABLED':
    'Disabled by server entitlement',
  'subscriptions.reason.ENTITLEMENT_EXPIRED': 'Server entitlement expired',
  'subscriptions.reason.SUBSCRIPTION_PRO': 'Included with Pro',
  'subscriptions.reason.SUBSCRIPTION_PRO_PLUS': 'Included with Pro+',
  'subscriptions.reason.TIER_DEFAULT_FREE': 'Included in Free',
  'subscriptions.reason.SUBSCRIPTION_INACTIVE':
    'Subscription inactive or expired',
  'subscriptions.reason.TIER_REQUIRED': 'Requires higher plan tier',
  'subscriptions.reason.ROLLOUT_EXCLUDED': 'Gradual rollout in progress',
};

export function tSubscriptions(
  locale: 'fr' | 'en',
  key: SubscriptionMessageKey,
  params?: Record<string, string | number>,
): string {
  const template =
    locale === 'fr' ? subscriptionsFr[key] : subscriptionsEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
