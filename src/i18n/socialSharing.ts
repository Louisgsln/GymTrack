export const socialSharingFr = {
  // Local-only transparency banner (P0-07)
  'socialSharing.localMode.title':
    'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
  'socialSharing.localMode.body':
    'Sans serveur Supabase connecté, utilisez un code snapshot portable (gt_diary_…) pour partager votre journal du jour avec un ami même hors-ligne.',
  'socialSharing.links.portableSnapshotTitle':
    'Code snapshot partageable du jour (compatible mode local)',
  'socialSharing.links.portableSnapshotHint':
    'Contient uniquement les champs autorisés (jamais vos notes privées, traitements ni poids). Votre ami peut le coller directement dans « Consulter un journal partagé ».',
  'socialSharing.links.sharePortableAction': 'Partager le snapshot du jour',
  'socialSharing.links.portableReady':
    'Code snapshot du journal prêt à être envoyé.',
  'socialSharing.links.usePortableCode': 'Utiliser le snapshot du jour',

  // Diary Sharing View (§140–§141)
  'socialSharing.diary.title': 'Partage du journal nutrition',
  'socialSharing.diary.defaultPrivateBadge': 'Journal privé par défaut',
  'socialSharing.diary.defaultPrivateDesc':
    'Votre journal alimentaire reste strictement privé tant que vous n’accordez pas explicitement une autorisation.',
  'socialSharing.diary.scopeLabel': 'Portée du partage',
  'socialSharing.diary.scope.PRIVATE': 'Privé',
  'socialSharing.diary.scope.FRIENDS': 'Amis',
  'socialSharing.diary.scope.PUBLIC': 'Public',
  'socialSharing.diary.scope.ACCESS_LINK': 'Lien d’accès',
  'socialSharing.diary.fieldsTitle': 'Champs autorisés',
  'socialSharing.diary.field.calories': 'Calories',
  'socialSharing.diary.field.macros': 'Macros',
  'socialSharing.diary.field.foods': 'Aliments et repas',
  'socialSharing.diary.field.water': 'Hydratation',
  'socialSharing.diary.lockedTitle': 'Toujours privés (verrouillés)',
  'socialSharing.diary.locked.notes':
    'Notes alimentaires privées — verrouillé privé',
  'socialSharing.diary.locked.medication':
    'Suivi traitement / GLP-1 — verrouillé privé',
  'socialSharing.diary.locked.weight': 'Poids corporel — exclu du partage',
  'socialSharing.diary.savePermission': 'Enregistrer l’autorisation',
  'socialSharing.diary.saving': 'Enregistrement…',
  'socialSharing.diary.permissionsTitle': 'Autorisations actives et révoquées',
  'socialSharing.diary.permissionsEmpty':
    'Aucune autorisation de partage active. Journal privé par défaut.',
  'socialSharing.diary.statusActive': 'Active',
  'socialSharing.diary.statusRevoked': 'Révoquée',
  'socialSharing.diary.revokePermission': 'Révoquer',
  'socialSharing.diary.saveError':
    'Impossible d’enregistrer cette autorisation.',
  'socialSharing.diary.revokeError':
    'Impossible de révoquer cette autorisation.',

  // Share Links (§141)
  'socialSharing.links.title': 'Liens de partage révocables',
  'socialSharing.links.subtitle':
    'Seul le condensat chiffré (SHA-256) est stocké. Révoquez un lien à tout moment.',
  'socialSharing.links.labelInput': 'Libellé du lien (facultatif)',
  'socialSharing.links.labelPlaceholder': 'Ex. Lien coach nutrition',
  'socialSharing.links.expiresInput': 'Expiration ISO (facultatif)',
  'socialSharing.links.expiresPlaceholder': '2026-10-01T00:00:00.000Z',
  'socialSharing.links.create': 'Créer un lien révocable',
  'socialSharing.links.noActivePermission':
    'Créez d’abord une autorisation non privée pour générer un lien.',
  'socialSharing.links.tokenBannerTitle':
    'Jeton à usage unique (affiché une seule fois)',
  'socialSharing.links.empty': 'Aucun lien de partage généré.',
  'socialSharing.links.accessCount': 'Consultations : {count}',
  'socialSharing.links.expiresAt': 'Expire le : {date}',
  'socialSharing.links.noExpiry': 'Sans date d’expiration',
  'socialSharing.links.revoke': 'Révoquer le lien',
  'socialSharing.links.createError': 'Impossible de créer le lien de partage.',
  'socialSharing.links.revokeError': 'Impossible de révoquer ce lien.',
  'socialSharing.links.shareAction': 'Copier / Partager le lien',
  'socialSharing.links.shareReady': 'Lien de partage prêt à être envoyé.',
  'socialSharing.links.shareError':
    'Impossible de partager ce lien pour le moment.',
  'socialSharing.links.defaultLabel': 'Lien de partage',

  // Friend Diary Viewer (§140–§142)
  'socialSharing.viewer.title': 'Journal partagé de {name}',
  'socialSharing.viewer.dateLabel': 'Date : {date}',
  'socialSharing.viewer.privacyNotice':
    'Notes privées, traitements et poids corporel ne sont jamais partagés.',
  'socialSharing.viewer.calories': 'Calories : {value} kcal',
  'socialSharing.viewer.macros': 'P {protein} g · G {carbs} g · L {fat} g',
  'socialSharing.viewer.water': 'Eau : {value} ml',
  'socialSharing.viewer.mealsTitle': 'Repas partagés',
  'socialSharing.viewer.foodsHidden':
    'Le détail des aliments n’est pas partagé par cette autorisation.',
  'socialSharing.viewer.emptyMeals': 'Aucun repas enregistré pour cette date.',
  'socialSharing.viewer.copyMeal': 'Copier le repas',
  'socialSharing.viewer.copiedMeal': 'Repas copié dans votre journal',
  'socialSharing.viewer.copying': 'Copie en cours…',
  'socialSharing.viewer.copyError':
    'Impossible de copier ce repas pour le moment.',
  'socialSharing.viewer.error.USER_BLOCKED':
    'Accès bloqué : ce journal n’est pas accessible.',
  'socialSharing.viewer.error.SOCIAL_PRIVACY_DENIED':
    'Ce journal nutrition est privé ou vous n’êtes pas autorisé à le consulter.',
  'socialSharing.viewer.error.DIARY_SHARE_REVOKED':
    'L’accès à ce journal partagé a été révoqué par son propriétaire.',
  'socialSharing.viewer.error.SHARE_LINK_EXPIRED':
    'Ce lien de partage a expiré.',

  // Leaderboards (§148)
  'socialSharing.leaderboards.title': 'Classements',
  'socialSharing.leaderboards.localBannerTitle':
    'Classement local (en attente de synchronisation amis)',
  'socialSharing.leaderboards.localBannerBody':
    'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté. Seules vos données locales sont affichées ici.',
  'socialSharing.leaderboards.scope.FRIENDS': 'Amis',
  'socialSharing.leaderboards.scope.GLOBAL': 'Global (opt-in)',
  'socialSharing.leaderboards.metric.WORKOUT_COUNT': 'Séances',
  'socialSharing.leaderboards.metric.TOTAL_VOLUME_KG': 'Volume (kg)',
  'socialSharing.leaderboards.metric.LOGGING_STREAK': 'Série (jours)',
  'socialSharing.leaderboards.metric.BEST_E1RM_KG': 'Meilleur 1RM est.',
  'socialSharing.leaderboards.optInNotice':
    'Le classement global est strictement volontaire (désactivé par défaut). Les comptes bloqués sont toujours exclus.',
  'socialSharing.leaderboards.optInEnabled':
    'Vous participez au classement global',
  'socialSharing.leaderboards.optInDisabled':
    'Classement global désactivé par défaut',
  'socialSharing.leaderboards.enableOptIn': 'Rejoindre le classement global',
  'socialSharing.leaderboards.disableOptIn': 'Quitter le classement global',
  'socialSharing.leaderboards.yourRank': 'Votre rang : #{rank}',
  'socialSharing.leaderboards.notRanked': 'Non classé dans cette vue',
  'socialSharing.leaderboards.youBadge': 'Vous',
  'socialSharing.leaderboards.empty':
    'Aucun participant éligible pour ce classement.',
  'socialSharing.leaderboards.soloNotice':
    'Vous êtes seul dans ce classement local pour le moment. Les amis qui activent la participation apparaîtront ici.',
  'socialSharing.leaderboards.optInError':
    'Impossible de mettre à jour votre participation au classement.',
  'socialSharing.leaderboards.unit.workouts': '{value} séances',
  'socialSharing.leaderboards.unit.kg': '{value} kg',
  'socialSharing.leaderboards.unit.days': '{value} j',

  // Privacy-Safe User Comparison (§149)
  'socialSharing.comparison.title': 'Comparaison d’entraînement',
  'socialSharing.comparison.subtitle':
    'Compare uniquement les indicateurs d’entraînement et de régularité autorisés.',
  'socialSharing.comparison.privacyBadge': 'Respect de la vie privée',
  'socialSharing.comparison.privacyNote':
    'Le poids corporel, les calories, le journal alimentaire et les traitements ne sont jamais comparés ni exposés.',
  'socialSharing.comparison.you': 'Vous',
  'socialSharing.comparison.peer': '{name}',
  'socialSharing.comparison.metric.workoutsLast30Days': 'Séances (30 jours)',
  'socialSharing.comparison.metric.weeklyVolumeKg': 'Volume hebdo (kg)',
  'socialSharing.comparison.metric.prCount': 'Records personnels (PR)',
  'socialSharing.comparison.metric.consistencyStreakDays':
    'Série de régularité (jours)',
  'socialSharing.comparison.deltaLabel': 'Écart : {delta}',
  'socialSharing.comparison.error.USER_BLOCKED':
    'Comparaison indisponible : l’utilisateur est bloqué.',
  'socialSharing.comparison.error.SOCIAL_PRIVACY_DENIED':
    'Cet utilisateur n’a pas activé le partage de comparaison.',
  'socialSharing.comparison.empty': 'Aucune comparaison sélectionnée.',
  'socialSharing.comparison.noOptedInFriends':
    'Aucun ami suivi n’a encore activé le partage de comparaison. Le consentement est toujours géré par chaque membre dans ses propres paramètres de confidentialité.',
  'socialSharing.comparison.selectFriendHint':
    'Sélectionnez un ami suivi pour vérifier si une comparaison mutuelle est disponible.',
  'socialSharing.comparison.viewerOptInOff':
    'Activez « Autoriser les comparaisons » dans votre profil social pour comparer vos statistiques avec vos amis volontaires.',
  'socialSharing.comparison.enableOwnOptIn':
    'Activer mon partage de comparaison',
  'socialSharing.comparison.disableOwnOptIn':
    'Désactiver mon partage de comparaison',
  'socialSharing.comparison.optInError':
    'Impossible de mettre à jour votre consentement de comparaison.',
} as const;

export type SocialSharingMessageKey = keyof typeof socialSharingFr;

export const socialSharingEn: Record<SocialSharingMessageKey, string> = {
  // Local-only transparency banner (P0-07)
  'socialSharing.localMode.title':
    'Local mode — multi-user sync requires a connected Supabase server',
  'socialSharing.localMode.body':
    'Without a connected Supabase server, use a portable snapshot code (gt_diary_…) to share today’s diary with a friend even offline.',
  'socialSharing.links.portableSnapshotTitle':
    'Portable daily snapshot code (works in local mode)',
  'socialSharing.links.portableSnapshotHint':
    'Includes only permitted fields (never private notes, medication, or body weight). Your friend can paste it straight into "Inspect a shared diary".',
  'socialSharing.links.sharePortableAction': 'Share today’s snapshot',
  'socialSharing.links.portableReady':
    'Portable diary snapshot code ready to send.',
  'socialSharing.links.usePortableCode': 'Use today’s snapshot code',

  // Diary Sharing View (§140–§141)
  'socialSharing.diary.title': 'Nutrition Diary Sharing',
  'socialSharing.diary.defaultPrivateBadge': 'Diary private by default',
  'socialSharing.diary.defaultPrivateDesc':
    'Your food diary remains strictly private until you explicitly grant a sharing permission.',
  'socialSharing.diary.scopeLabel': 'Share scope',
  'socialSharing.diary.scope.PRIVATE': 'Private',
  'socialSharing.diary.scope.FRIENDS': 'Friends',
  'socialSharing.diary.scope.PUBLIC': 'Public',
  'socialSharing.diary.scope.ACCESS_LINK': 'Access link',
  'socialSharing.diary.fieldsTitle': 'Shared fields',
  'socialSharing.diary.field.calories': 'Calories',
  'socialSharing.diary.field.macros': 'Macros',
  'socialSharing.diary.field.foods': 'Foods & meals',
  'socialSharing.diary.field.water': 'Water',
  'socialSharing.diary.lockedTitle': 'Always private (locked)',
  'socialSharing.diary.locked.notes': 'Private food notes — locked private',
  'socialSharing.diary.locked.medication':
    'Medication / GLP-1 logs — locked private',
  'socialSharing.diary.locked.weight': 'Body weight — never shared',
  'socialSharing.diary.savePermission': 'Save share permission',
  'socialSharing.diary.saving': 'Saving…',
  'socialSharing.diary.permissionsTitle': 'Active & revoked permissions',
  'socialSharing.diary.permissionsEmpty':
    'No sharing permissions configured. Diary private by default.',
  'socialSharing.diary.statusActive': 'Active',
  'socialSharing.diary.statusRevoked': 'Revoked',
  'socialSharing.diary.revokePermission': 'Revoke',
  'socialSharing.diary.saveError': 'Unable to save this permission.',
  'socialSharing.diary.revokeError': 'Unable to revoke this permission.',

  // Share Links (§141)
  'socialSharing.links.title': 'Revocable Share Links',
  'socialSharing.links.subtitle':
    'Only the SHA-256 token digest is stored. Revoke any link at any time.',
  'socialSharing.links.labelInput': 'Link label (optional)',
  'socialSharing.links.labelPlaceholder': 'e.g. Nutrition coach link',
  'socialSharing.links.expiresInput': 'Expiry ISO timestamp (optional)',
  'socialSharing.links.expiresPlaceholder': '2026-10-01T00:00:00.000Z',
  'socialSharing.links.create': 'Create revocable link',
  'socialSharing.links.noActivePermission':
    'Create a non-private share permission first to mint a share link.',
  'socialSharing.links.tokenBannerTitle': 'One-time share token (shown once)',
  'socialSharing.links.empty': 'No share links created yet.',
  'socialSharing.links.accessCount': 'Views: {count}',
  'socialSharing.links.expiresAt': 'Expires: {date}',
  'socialSharing.links.noExpiry': 'No expiration set',
  'socialSharing.links.revoke': 'Revoke link',
  'socialSharing.links.createError': 'Unable to create share link.',
  'socialSharing.links.revokeError': 'Unable to revoke this share link.',
  'socialSharing.links.shareAction': 'Copy / Share link',
  'socialSharing.links.shareReady': 'Share link ready to send.',
  'socialSharing.links.shareError': 'Unable to share this link right now.',
  'socialSharing.links.defaultLabel': 'Share link',

  // Friend Diary Viewer (§140–§142)
  'socialSharing.viewer.title': '{name}’s Shared Diary',
  'socialSharing.viewer.dateLabel': 'Date: {date}',
  'socialSharing.viewer.privacyNotice':
    'Private notes, medication logs, and body weight are never shared.',
  'socialSharing.viewer.calories': 'Calories: {value} kcal',
  'socialSharing.viewer.macros': 'P {protein} g · C {carbs} g · F {fat} g',
  'socialSharing.viewer.water': 'Water: {value} ml',
  'socialSharing.viewer.mealsTitle': 'Shared meals',
  'socialSharing.viewer.foodsHidden':
    'Individual food items are hidden under this share permission.',
  'socialSharing.viewer.emptyMeals': 'No meals logged for this date.',
  'socialSharing.viewer.copyMeal': 'Copy Meal',
  'socialSharing.viewer.copiedMeal': 'Meal copied to your diary',
  'socialSharing.viewer.copying': 'Copying…',
  'socialSharing.viewer.copyError': 'Unable to copy this meal right now.',
  'socialSharing.viewer.error.USER_BLOCKED':
    'Access blocked: this diary is not accessible.',
  'socialSharing.viewer.error.SOCIAL_PRIVACY_DENIED':
    'This nutrition diary is private or you are not authorized to view it.',
  'socialSharing.viewer.error.DIARY_SHARE_REVOKED':
    'Access to this shared diary has been revoked by its owner.',
  'socialSharing.viewer.error.SHARE_LINK_EXPIRED':
    'This share link has expired.',

  // Leaderboards (§148)
  'socialSharing.leaderboards.title': 'Leaderboards',
  'socialSharing.leaderboards.localBannerTitle':
    'Local leaderboard (waiting for friend sync)',
  'socialSharing.leaderboards.localBannerBody':
    'Local mode — multi-user sync requires a connected Supabase server. Only your local stats are shown here.',
  'socialSharing.leaderboards.scope.FRIENDS': 'Friends',
  'socialSharing.leaderboards.scope.GLOBAL': 'Global (opt-in)',
  'socialSharing.leaderboards.metric.WORKOUT_COUNT': 'Workouts',
  'socialSharing.leaderboards.metric.TOTAL_VOLUME_KG': 'Volume (kg)',
  'socialSharing.leaderboards.metric.LOGGING_STREAK': 'Streak (days)',
  'socialSharing.leaderboards.metric.BEST_E1RM_KG': 'Best e1RM',
  'socialSharing.leaderboards.optInNotice':
    'Global leaderboards are strictly opt-in (off by default). Blocked accounts are always excluded.',
  'socialSharing.leaderboards.optInEnabled':
    'You are opted into global leaderboards',
  'socialSharing.leaderboards.optInDisabled':
    'Global leaderboard off by default',
  'socialSharing.leaderboards.enableOptIn': 'Opt into global leaderboard',
  'socialSharing.leaderboards.disableOptIn': 'Leave global leaderboard',
  'socialSharing.leaderboards.yourRank': 'Your rank: #{rank}',
  'socialSharing.leaderboards.notRanked': 'Not ranked in this view',
  'socialSharing.leaderboards.youBadge': 'You',
  'socialSharing.leaderboards.empty':
    'No eligible participants for this leaderboard.',
  'socialSharing.leaderboards.soloNotice':
    'Only your profile is shown in this local leaderboard so far. Friends who opt in will appear here.',
  'socialSharing.leaderboards.optInError':
    'Unable to update your leaderboard participation.',
  'socialSharing.leaderboards.unit.workouts': '{value} workouts',
  'socialSharing.leaderboards.unit.kg': '{value} kg',
  'socialSharing.leaderboards.unit.days': '{value} d',

  // Privacy-Safe User Comparison (§149)
  'socialSharing.comparison.title': 'Training Comparison',
  'socialSharing.comparison.subtitle':
    'Compares opted-in training and consistency metrics only.',
  'socialSharing.comparison.privacyBadge': 'Privacy-safe',
  'socialSharing.comparison.privacyNote':
    'Body weight, calories, food diary entries, and medication logs are never compared or exposed.',
  'socialSharing.comparison.you': 'You',
  'socialSharing.comparison.peer': '{name}',
  'socialSharing.comparison.metric.workoutsLast30Days': 'Workouts (30 days)',
  'socialSharing.comparison.metric.weeklyVolumeKg': 'Weekly volume (kg)',
  'socialSharing.comparison.metric.prCount': 'Personal records (PRs)',
  'socialSharing.comparison.metric.consistencyStreakDays':
    'Consistency streak (days)',
  'socialSharing.comparison.deltaLabel': 'Delta: {delta}',
  'socialSharing.comparison.error.USER_BLOCKED':
    'Comparison unavailable: user is blocked.',
  'socialSharing.comparison.error.SOCIAL_PRIVACY_DENIED':
    'This user has not opted into training comparisons.',
  'socialSharing.comparison.empty': 'No comparison selected.',
  'socialSharing.comparison.noOptedInFriends':
    'No followed friends have opted into training comparisons yet. Consent is always controlled by each member in their own privacy settings.',
  'socialSharing.comparison.selectFriendHint':
    'Select a followed friend to check whether a mutual comparison is available.',
  'socialSharing.comparison.viewerOptInOff':
    'Enable "Allow user comparisons" in your social privacy settings to compare stats with opted-in friends.',
  'socialSharing.comparison.enableOwnOptIn': 'Enable my comparison opt-in',
  'socialSharing.comparison.disableOwnOptIn': 'Disable my comparison opt-in',
  'socialSharing.comparison.optInError':
    'Unable to update your comparison opt-in.',
};

export function tSocialSharing(
  locale: 'fr' | 'en',
  key: SocialSharingMessageKey,
  params?: Record<string, string | number>,
): string {
  const template =
    locale === 'fr' ? socialSharingFr[key] : socialSharingEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
